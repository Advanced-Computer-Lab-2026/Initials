const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const CourseProject = require('../models/CourseProject');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const Term = require('../models/Term');
const { editProject, finalizeProject, placesLeft, requireCondition, teamFor } = require('../services/courseProjects');
const projectRoutes = require('../routes/courseProjectRoutes');

const newId = () => new mongoose.Types.ObjectId();

function mockProject(t, fields) {
  let saved = {
    _id: newId(),
    courseOffering: newId(),
    createdBy: newId(),
    title: 'ACL project',
    teamSize: 3,
    __v: 0,
    ...fields,
  };
  t.mock.method(CourseProject, 'findById', () => Object.assign(
    Promise.resolve(CourseProject.hydrate(saved)),
    { select: () => ({ lean: async () => saved }) },
  ));
  t.mock.method(CourseProject.collection, 'updateOne', async (filter, update) => {
    if (filter.$expr && saved.formationDeadline <= new Date()) return { matchedCount: 0 };
    if (filter.__v !== saved.__v) return { matchedCount: 0 };
    // The tested edits change team subdocuments, which Mongoose may write by dotted path.
    const next = CourseProject.hydrate(saved);
    for (const [path, value] of Object.entries(update.$set ?? {})) next.set(path, value);
    for (const [path, operation] of Object.entries(update.$push ?? {})) {
      next.get(path).push(...(operation.$each ?? [operation]));
    }
    saved = next.toObject();
    saved.__v += update.$inc?.__v ?? 0;
    return { matchedCount: 1 };
  });
  return () => saved;
}

test('deadline fills existing teams, creates overflow teams, and finalizes once', async t => {
  const [owner, ...remaining] = Array.from({ length: 7 }, newId);
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() - 1000),
    teams: [{
      _id: newId(), owner, members: [owner], recruiting: false,
      applications: [{ applicant: remaining[0], status: 'pending' }],
    }],
  });
  t.mock.method(StudentSchedule, 'distinct', async () => [owner, ...remaining]);
  t.mock.method(Student, 'find', () => ({
    select: () => ({ lean: async () => [owner, ...remaining].map(_id => ({ _id })) }),
  }));

  await finalizeProject(getSaved()._id);
  const finalized = getSaved();
  assert.ok(finalized.finalizedAt);
  assert.deepEqual(finalized.teams.map(team => team.members.length), [3, 3, 1]);
  assert.equal(String(finalized.teams[0].members[0]), String(owner));
  assert.equal(finalized.teams[0].applications[0].status, 'closed');
  assert.deepEqual(finalized.teams.flatMap(team => team.members.map(String)).sort(),
    [owner, ...remaining].map(String).sort());
  assert.deepEqual(finalized.teams.flatMap(team => team.randomlyAssignedMembers.map(String)).sort(),
    remaining.map(String).sort());
  await finalizeProject(finalized._id);
  assert.equal(getSaved(), finalized);
});

test('concurrent edits compete for one remaining place', async t => {
  const owner = newId();
  const getSaved = mockProject(t, {
    teamSize: 2,
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [{ _id: newId(), owner, members: [owner] }],
  });
  const results = await Promise.allSettled([newId(), newId()].map(student =>
    editProject(getSaved()._id, project => {
      const team = project.teams[0];
      requireCondition(placesLeft(project, team) > 0, 409, 'Team is full.');
      team.members.push(student);
    }, { recruiting: true })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.projectStatus, 409);
  assert.equal(getSaved().teams[0].members.length, 2);
});

test('only the team owner can reopen a closed offer before the deadline', async t => {
  const owner = newId();
  const teamId = newId();
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [{ _id: teamId, owner, members: [owner], recruiting: false }],
  });
  t.mock.method(StudentSchedule, 'exists', async () => ({ _id: newId() }));
  const route = projectRoutes.stack.find(layer => layer.route?.path === '/:projectId/teams/:teamId/reopen');
  const reopen = route.route.stack.at(-1).handle;
  async function request(userId) {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() {} };
    await reopen({ user: { _id: userId }, params: { projectId: getSaved()._id, teamId } },
      response, error => { throw error; });
    return response.statusCode;
  }
  assert.equal(await request(newId()), 403);
  assert.equal(await request(owner), 200);
  assert.equal(getSaved().teams[0].recruiting, true);
  getSaved().formationDeadline = new Date(Date.now() - 1);
  assert.equal(await request(owner), 409);
});

test('one student cannot join two teams through concurrent project edits', async t => {
  const student = newId();
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [newId(), newId()].map(owner => ({ _id: newId(), owner, members: [owner] })),
  });
  const results = await Promise.allSettled(getSaved().teams.map(({ _id }) =>
    editProject(getSaved()._id, project => {
      requireCondition(!teamFor(project, student), 409, 'Student already has a team.');
      project.teams.id(_id).members.push(student);
    }, { recruiting: true })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.projectStatus, 409);
  assert.equal(getSaved().teams.filter(team => team.members.map(String).includes(String(student))).length, 1);
});

test('leaving transfers team ownership and removes a team when its last member leaves', async t => {
  const [owner, teammate, teamId] = [newId(), newId(), newId()];
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [{ _id: teamId, owner, members: [owner, teammate], recruiting: true }],
  });
  t.mock.method(StudentSchedule, 'exists', async () => ({ _id: newId() }));
  const route = projectRoutes.stack.find(layer => layer.route?.path === '/:projectId/teams/:teamId/membership');
  const leave = route.route.stack.at(-1).handle;
  async function request(student) {
    const response = {
      statusCode: 200, status(code) { this.statusCode = code; return this; }, json() {}, end() {},
    };
    await leave({ user: { _id: student }, params: { projectId: getSaved()._id, teamId } },
      response, error => { throw error; });
    return response.statusCode;
  }
  assert.equal(await request(newId()), 404);
  assert.equal(await request(owner), 204);
  assert.equal(String(getSaved().teams[0].owner), String(teammate));
  assert.deepEqual(getSaved().teams[0].members.map(String), [String(teammate)]);
  assert.equal(await request(teammate), 204);
  assert.equal(getSaved().teams.length, 0);
});

test('only the applicant can withdraw a pending application', async t => {
  const [owner, applicant, teamId, applicationId] = [newId(), newId(), newId(), newId()];
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [{
      _id: teamId, owner, members: [owner],
      applications: [{ _id: applicationId, applicant, status: 'pending' }],
    }],
  });
  t.mock.method(StudentSchedule, 'exists', async () => ({ _id: newId() }));
  const route = projectRoutes.stack.find(layer => layer.route?.path.endsWith('/applications/:applicationId/withdraw'));
  const withdraw = route.route.stack.at(-1).handle;
  async function request(student) {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() {} };
    await withdraw({ user: { _id: student }, params: { projectId: getSaved()._id, teamId, applicationId } },
      response, error => { throw error; });
    return response.statusCode;
  }
  assert.equal(await request(owner), 404);
  assert.equal(await request(applicant), 200);
  assert.equal(getSaved().teams[0].applications[0].status, 'withdrawn');
  assert.equal(await request(applicant), 200);
  getSaved().teams[0].applications[0].status = 'accepted';
  assert.equal(await request(applicant), 409);
});

test('instructor can edit an active project, but cannot shrink below an existing roster', async t => {
  const [owner, teammate, termId] = [newId(), newId(), newId()];
  const getSaved = mockProject(t, {
    formationDeadline: new Date(Date.now() + 60_000),
    teams: [{ _id: newId(), owner, members: [owner, teammate], recruiting: true }],
  });
  t.mock.method(Instructor, 'findOne', () => ({ select: () => ({ lean: async () => ({ _id: newId() }) }) }));
  t.mock.method(CourseOffering, 'distinct', async () => [getSaved().courseOffering]);
  const termStart = new Date(Date.now() + 30_000);
  const termEnd = new Date(Date.now() + 180_000);
  t.mock.method(Term, 'findOne', () => ({
    select: () => ({ lean: async () => ({ _id: termId, termStart, termEnd }) }),
  }));
  const offeringExists = t.mock.method(CourseOffering, 'exists', async query => {
    assert.equal(query.term, termId);
    return { _id: getSaved().courseOffering };
  });
  const route = projectRoutes.stack.find(layer => layer.route?.path === '/:projectId' && layer.route.methods.patch);
  const edit = route.route.stack.at(-1).handle;
  async function request(teamSize, deadline = new Date(Date.now() + 120_000)) {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() {} };
    await edit({
      user: { email: 'instructor@example.com' },
      params: { projectId: getSaved()._id },
      body: { title: 'Updated title', teamSize, formationDeadline: deadline.toISOString() },
    }, response, error => { throw error; });
    return response.statusCode;
  }
  assert.equal(await request(1), 409);
  assert.equal(await request(2, new Date(termStart.getTime() - 1000)), 400);
  assert.equal(await request(2, new Date(termEnd.getTime() + 1000)), 400);
  assert.equal(getSaved().title, 'ACL project');
  assert.equal(await request(2), 200);
  assert.equal(getSaved().teamSize, 2);
  assert.equal(getSaved().title, 'Updated title');
  assert.equal(getSaved().teams[0].recruiting, false);
  offeringExists.mock.mockImplementation(async () => null);
  assert.equal(await request(3), 409);
});

test('project creation rejects an offering that already has a project', async t => {
  const [offeringId, termId] = [newId(), newId()];
  const start = new Date(Date.now() - 60_000);
  const end = new Date(Date.now() + 120_000);
  t.mock.method(Instructor, 'findOne', () => ({ select: () => ({ lean: async () => ({ _id: newId() }) }) }));
  t.mock.method(CourseOffering, 'distinct', async () => [offeringId]);
  t.mock.method(CourseOffering, 'exists', async () => ({ _id: offeringId }));
  t.mock.method(Term, 'findOne', () => ({
    select: () => ({ lean: async () => ({ _id: termId, termStart: start, termEnd: end }) }),
  }));
  t.mock.method(CourseProject, 'exists', async () => ({ _id: newId() }));
  const createProject = t.mock.method(CourseProject, 'create', async () => assert.fail('Duplicate project created'));
  const route = projectRoutes.stack.find(layer => layer.route?.path === '/' && layer.route.methods.post);
  const response = {
    statusCode: 200, status(code) { this.statusCode = code; return this; },
    json(result) { this.result = result; },
  };
  await route.route.stack.at(-1).handle({
    user: { email: 'instructor@example.com' },
    body: {
      courseOfferingId: offeringId, title: 'Project 2', teamSize: 3,
      formationDeadline: new Date(Date.now() + 60_000).toISOString(),
    },
  }, response, error => { throw error; });
  assert.equal(response.statusCode, 409);
  assert.equal(response.result.message, 'This course offering already has a project.');
  assert.equal(createProject.mock.callCount(), 0);
});
