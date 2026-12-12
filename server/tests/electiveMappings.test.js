const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const CourseResult = require('../models/CourseResult');
const Student = require('../models/Student');
const User = require('../models/User');
const app = require('../src/app');

test('an admin can create and edit a catalogue mapping that changes the student recommendations', async (t) => {
  const id = (n) => n.toString(16).padStart(24, '0');
  const [admin, student, courseId, path, otherPath, skill, secondSkill, outsideSkill, prerequisite, inactiveSkill] =
    Array.from({ length: 10 }, (_, index) => id(index + 1));
  const users = { [admin]: 'administrator', [student]: 'student' };
  const course = {
    _id: courseId, courseCode: 'CSEN 1999', name: 'Applied Constraint Programming', courseType: 'elective', facultyMajor: ['CS'],
    prerequisites: [{ _id: prerequisite, courseCode: 'TEST 101', name: 'Introductory Course' }],
  };
  const demo = { ...course, _id: id(20), courseCode: 'DEMO CSEN 909', name: 'Cloud Computing' };
  const legacyDemo = { ...demo, _id: id(21), courseCode: 'CSEN 909' };
  const core = { _id: prerequisite, courseType: 'core' };
  const paths = [
    { _id: path, name: 'Software Engineering', active: true, skillIds: [skill, secondSkill, inactiveSkill] },
    { _id: otherPath, name: 'Networking', active: true, skillIds: [outsideSkill] },
  ];
  const skills = [
    { _id: skill, name: 'databases', active: true },
    { _id: secondSkill, name: 'web development', active: true },
    { _id: outsideSkill, name: 'routing', active: true },
    { _id: inactiveSkill, name: 'retired skill', active: false },
  ];
  const query = (value) => ({
    select() { return this; },
    collation() { return this; },
    sort() { return this; },
    populate() { return this; },
    async lean() { return value; },
  });
  const withSkills = (item) => ({
    ...item, skillIds: item.skillIds.map((id) => skills.find((skill) => skill._id === id && skill.active)).filter(Boolean),
  });
  const mappings = new Map();
  const published = new Set([course._id, legacyDemo._id, prerequisite]);
  let studentMajor = 'CS';
  let courseResults = [];
  t.mock.method(User, 'findById', (userId) => ({ select: async () => ({ _id: userId, role: users[userId], isActive: true }) }));
  t.mock.method(Course, 'find', (filter) => {
    assert.equal(filter.courseType, 'elective');
    return query([course, demo, legacyDemo, core].filter((item) =>
      item.courseType === filter.courseType && filter._id.$in.includes(item._id)));
  });
  t.mock.method(CourseOffering, 'distinct', async (field, filter) => {
    assert.equal(field, 'course');
    assert.equal(filter.isPublished, true);
    return [...published].filter((courseId) => !filter.course || filter.course.$in.includes(courseId));
  });
  t.mock.method(CourseOffering, 'exists', async ({ course, isPublished }) => isPublished && published.has(course));
  t.mock.method(Course, 'findById', (courseIdToFind) => query(
    [course, demo, legacyDemo, { _id: prerequisite, courseType: 'core' }].find((item) => item._id === courseIdToFind) ?? null,
  ));
  t.mock.method(CareerPath, 'find', ({ _id }) => query(_id
    ? paths.filter((item) => item.active && _id.$in.includes(item._id))
    : paths.filter((item) => item.active).map(withSkills)));
  t.mock.method(CareerPath, 'findOne', ({ _id, name }) => query(paths.find((item) => _id
    ? item._id === _id && item.active : item.name.toLowerCase() === name.toLowerCase())));
  t.mock.method(CareerPath, 'create', async (values) => {
    const added = { ...values, _id: id(12), active: true, skillIds: [] };
    paths.push(added);
    return added;
  });
  t.mock.method(CareerPath, 'exists', async ({ _id }) => paths.some((item) => item._id === _id && item.active));
  t.mock.method(CareerPath, 'findOneAndUpdate', ({ _id }, { $addToSet, $pull }) => {
    const item = paths.find((path) => path._id === _id && path.active);
    if (!item) return query(null);
    item.skillIds = $pull ? item.skillIds.filter((id) => id !== $pull.skillIds)
      : [...new Set([...item.skillIds, $addToSet.skillIds])];
    return query(withSkills(item));
  });
  t.mock.method(CareerPath, 'updateOne', async ({ _id }, { $set }) => {
    const item = paths.find((path) => path._id === _id);
    if (item) Object.assign(item, $set);
    return { matchedCount: item ? 1 : 0 };
  });
  t.mock.method(Skill, 'find', ({ _id }) => query(skills.filter((item) => item.active && _id.$in.includes(item._id))));
  t.mock.method(Skill, 'findOne', ({ name }) => query(skills.find((item) => item.name.toLowerCase() === name.toLowerCase())));
  t.mock.method(Skill, 'create', async (values) => {
    const added = { ...values, _id: id(13), active: true };
    skills.push(added);
    return added;
  });
  t.mock.method(Student, 'findById', () => query({ _id: student, major: studentMajor }));
  t.mock.method(CourseResult, 'find', () => query(courseResults));
  t.mock.method(ElectiveSkillMapping, 'findOne', ({ course }) => query(mappings.get(String(course)) ?? null));
  t.mock.method(ElectiveSkillMapping, 'findOneAndUpdate', ({ course }, { $set }, { upsert }) => {
    assert.equal(String(course), courseId);
    assert.equal(upsert, true);
    const mapping = { _id: id(11), course, ...$set };
    mappings.set(String(course), mapping);
    return query(mapping);
  });
  t.mock.method(ElectiveSkillMapping, 'find', ({ careerPathIds }) => query([...mappings.values(), {
    course: core._id, careerPathIds: [path], skillIds: [skill],
  }]
    .filter((mapping) => mapping.careerPathIds.includes(careerPathIds))
    .map((mapping) => ({ ...mapping, course: mapping.course === core._id ? core : course }))));

  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'elective-mapping-test';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));

  async function request(route, user, method = 'GET', payload) {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.Authorization = `Bearer ${jwt.sign({ id: user }, process.env.JWT_SECRET)}`;
    const routePath = route.startsWith('/') ? route : `/career/${route}`;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${routePath}`, {
      method, headers, body: JSON.stringify(payload),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }

  const route = `mappings/${courseId}`;
  const initial = { careerPathIds: [path, otherPath], skillIds: [skill, outsideSkill] };
  assert.equal((await request('mappings', student)).status, 403);
  for (const [endpoint, method] of [
    ['/career/management', 'GET'], ['/career-paths/' + path, 'PATCH'],
    ['/career/skills', 'POST'], ['/career/skills/' + skill, 'PATCH'], ['/career/skills/' + skill, 'DELETE'],
  ]) {
    const body = method === 'GET' ? undefined : {};
    assert.equal((await request(endpoint, null, method, body)).status, 401);
    assert.equal((await request(endpoint, student, method, body)).status, 403);
  }
  const listed = await request('mappings', admin);
  assert.deepEqual(listed.body.map((item) => item.courseCode), [course.courseCode, legacyDemo.courseCode]);
  published.delete(legacyDemo._id);
  assert.deepEqual((await request('mappings', admin)).body.map(item => item.courseCode), [course.courseCode]);
  assert.equal((await request(`mappings/${legacyDemo._id}`, admin, 'PUT', initial)).status, 409);
  published.add(legacyDemo._id);
  assert.deepEqual(await request(`mappings/${legacyDemo._id}`, admin), { status: 200, body: null });
  assert.equal((await request(route, null)).status, 401);
  assert.equal((await request(route, student)).status, 403);
  assert.equal((await request(route, student, 'PUT', initial)).status, 403);
  assert.equal((await request(`mappings/${prerequisite}`, admin, 'PUT', initial)).status, 400);
  assert.equal((await request(`mappings/${id(99)}`, admin, 'PUT', initial)).status, 404);
  assert.equal((await request(route, admin, 'PUT', { careerPathIds: [], skillIds: [] })).status, 400);
  assert.equal((await request(route, admin, 'PUT', { careerPathIds: [id(99)], skillIds: [] })).status, 400);
  assert.equal((await request(route, admin, 'PUT', { careerPathIds: [path], skillIds: [inactiveSkill] })).status, 400);
  const invalid = await request(route, admin, 'PUT', { careerPathIds: [path], skillIds: [outsideSkill] });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.message, /does not belong/);
  assert.deepEqual(await request(route, admin), { status: 200, body: null });

  const created = await request(route, admin, 'PUT', initial);
  assert.equal(created.status, 200);
  assert.deepEqual((await request(route, admin)).body, created.body);
  const recommend = (skillIds, careerPathId = path) =>
    request('recommendations', student, 'POST', { careerPathId, skillIds });
  assert.equal((await recommend([])).body.blocked[0].score, null);
  const firstMatches = (await recommend([skill, secondSkill])).body.blocked;
  assert.deepEqual(firstMatches.map((item) => item.code), [course.courseCode]);
  const [first] = firstMatches;
  assert.equal(first.score, 100);
  assert.equal(first.explanation, '1 of 1 required skills matched');
  assert.deepEqual(first.matchedSkills.map((item) => item._id), [skill]);
  assert.deepEqual(first.missingPrerequisites, [{ code: 'TEST 101', name: 'Introductory Course' }]);
  assert.equal((await recommend([outsideSkill], otherPath)).body.blocked[0].score, 100);

  const updated = await request(route, admin, 'PUT', { careerPathIds: [path], skillIds: [skill, secondSkill] });
  assert.equal(updated.body._id, created.body._id);
  assert.equal(mappings.size, 1);
  assert.deepEqual((await request(route, admin)).body, updated.body);
  const partial = (await recommend([skill])).body.blocked[0];
  assert.equal(partial.score, 50);
  assert.deepEqual(partial.missingSkills.map((item) => item._id), [secondSkill]);
  assert.equal((await recommend([skill, secondSkill])).body.blocked[0].score, 100);
  assert.equal((await recommend([outsideSkill], otherPath)).body.blocked.length, 0);
  courseResults = [{ course: { _id: prerequisite, courseCode: 'TEST 101' } }];
  assert.equal((await recommend([skill, secondSkill])).body.eligible[0].score, 100);
  studentMajor = 'DMET';
  assert.equal((await recommend([skill, secondSkill])).body.eligible.length, 0);

  studentMajor = 'CS';
  const pathBody = { name: ' Cloud Engineering ', description: 'Deploy and operate cloud services.' };
  assert.equal((await request('/career-paths', student, 'POST', pathBody)).status, 403);
  const newPath = await request('/career-paths', admin, 'POST', pathBody);
  assert.equal(newPath.status, 201);
  assert.equal(newPath.body.name, 'Cloud Engineering');
  assert.equal((await request('/career-paths', admin, 'POST', { name: 'cloud engineering' })).status, 409);
  const skillsRoute = `/career-paths/${newPath.body._id}/skills`;
  assert.equal((await request(skillsRoute, student, 'POST', { name: 'cloud deployments' })).status, 403);
  assert.equal((await request(skillsRoute, admin, 'POST', { name: 'retired skill' })).status, 409);
  assert.equal((await request('/career-paths/invalid/skills', admin, 'POST', { name: 'cloud deployments' })).status, 400);
  const newSkill = await request(skillsRoute, admin, 'POST', { name: 'cloud deployments' });
  assert.equal(newSkill.status, 200);
  const cloudSkill = newSkill.body.skills[0];
  const reused = await request(skillsRoute, admin, 'POST', { name: 'Cloud Deployments' });
  assert.deepEqual(reused.body.skills, [cloudSkill]);
  const shared = await request(skillsRoute, admin, 'POST', { name: 'Databases' });
  assert.deepEqual(shared.body.skills.map((item) => item._id), [cloudSkill._id, skill]);

  const studentPaths = await request('/career-paths', student);
  assert.equal(studentPaths.status, 200);
  assert.deepEqual(studentPaths.body.find((item) => item._id === newPath.body._id), shared.body);
  const saved = await request(route, admin, 'PUT', { careerPathIds: [newPath.body._id], skillIds: [cloudSkill._id] });
  assert.equal(saved.status, 200);
  const cloudMatches = await recommend([cloudSkill._id, skill], newPath.body._id);
  assert.equal(cloudMatches.body.eligible[0].score, 100);
  assert.deepEqual(cloudMatches.body.eligible[0].matchedSkills, [cloudSkill]);

  const sharedSkillRoute = `${skillsRoute}/${skill}`;
  assert.equal((await request(sharedSkillRoute, student, 'DELETE')).status, 403);
  const unlinked = await request(sharedSkillRoute, admin, 'DELETE');
  assert.equal(unlinked.status, 200);
  assert.deepEqual(unlinked.body.skills, [cloudSkill]);
  const afterUnlink = await request('/career-paths', student);
  assert.ok(afterUnlink.body.find((item) => item._id === path).skills.some((item) => item._id === skill));

  const pathRoute = `/career-paths/${newPath.body._id}`;
  assert.equal((await request(pathRoute, student, 'DELETE')).status, 403);
  assert.equal((await request(pathRoute, admin, 'DELETE')).status, 204);
  const afterRemoval = await request('/career-paths', student);
  assert.ok(!afterRemoval.body.some((item) => item._id === newPath.body._id));
});
