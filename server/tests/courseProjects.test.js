const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const CourseProject = require('../models/CourseProject');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const { editProject, finalizeProject, placesLeft, requireCondition } = require('../services/courseProjects');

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
  t.mock.method(CourseProject, 'findById', async () => CourseProject.hydrate(saved));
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
