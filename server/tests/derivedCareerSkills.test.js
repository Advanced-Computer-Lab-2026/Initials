const { test } = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const Mapping = require('../models/ElectiveSkillMapping');
const CourseOffering = require('../models/CourseOffering');
const Student = require('../models/Student');
const CourseResult = require('../models/CourseResult');
const { loadCareerExplorer } = require('../services/careerExplorerService');
const { saveElectiveSkills, saveCareerElectives } = require('../services/electiveMappingService');
const { saveSkill, updateCareerPath } = require('../services/careerCatalogueService');
const id = (n) => n.toString(16).padStart(24, '0');
const query = (value) => ({
  select() { return this; }, sort() { return this; }, session() { return this; },
  populate() { return this; }, async lean() { return value; },
});

test('independent elective writes flow through to every derived career, with shared skills counted once', async ({ mock }) => {
  const [a, b, c, first, second, analysis, shared, network, manual] = Array.from({ length: 9 }, (_, n) => id(n + 1));
  const paths = [
    { _id: first, name: 'Data', skillIds: [manual] },
    { _id: second, name: 'Networks', skillIds: [] },
  ];
  const courses = [a, b, c].map((_id, index) => ({ _id, courseCode: 'TEST ' + index, courseType: 'elective' }));
  const skills = [analysis, shared, network, manual].map((_id, index) => ({ _id, name: 'Skill ' + index }));
  const mappings = new Map([
    [a, { _id: id(20), course: courses[0], careerPathIds: [first, second], skillIds: [analysis, shared] }],
    [b, { _id: id(21), course: courses[1], careerPathIds: [first], skillIds: [shared, network] }],
  ]);
  const session = { async withTransaction(work) { await work(); }, async endSession() {} };
  mock.method(CareerPath, 'startSession', async () => session);
  mock.method(CareerPath, 'find', () => query(paths));
  mock.method(CareerPath, 'updateOne', async () => ({ matchedCount: 1 }));
  mock.method(Course, 'findById', (value) => query(courses.find(({ _id }) => _id === value)));
  mock.method(Course, 'countDocuments', ({ _id }) => ({ async session() { return _id.$in.filter((value) => [a,b,c].includes(value)).length; } }));
  mock.method(Skill, 'find', () => query(skills));
  mock.method(Skill, 'countDocuments', async ({ _id }) => skills.filter((skill) => _id.$in.includes(skill._id)).length);
  mock.method(Student, 'findById', () => query({ major: 'CS' }));
  mock.method(CourseResult, 'find', () => query([]));
  mock.method(CourseOffering, 'distinct', async () => [a, b, c]);
  mock.method(Mapping, 'find', (filter) => query([...mappings.values()].filter((mapping) => !filter || mapping.careerPathIds.includes(filter.careerPathIds))));
  mock.method(Mapping, 'findOne', ({ course }) => query(mappings.get(course)));
  mock.method(Mapping, 'updateOne', ({ _id, skillIds }, { $set }) => {
    const row = [...mappings.values()].find((mapping) => mapping._id === _id);
    assert.deepEqual(skillIds, row.skillIds);
    Object.assign(row, $set);
    return { matchedCount: 1 };
  });
  mock.method(Mapping, 'create', ({ course, skillIds }) => {
    mappings.set(course, { _id: id(22), course: courses.find(({ _id }) => _id === course), skillIds, careerPathIds: [] });
  });
  mock.method(Mapping, 'updateMany', ({ course }, { $pull }) => {
    for (const value of course.$in) {
      const row = mappings.get(value);
      row.careerPathIds = row.careerPathIds.filter((path) => path !== $pull.careerPathIds);
    }
  });
  mock.method(Mapping, 'bulkWrite', (operations) => {
    for (const { updateOne } of operations) {
      const row = mappings.get(updateOne.filter.course);
      row.careerPathIds.push(updateOne.update.$addToSet.careerPathIds);
    }
  });
  const read = async () => (await loadCareerExplorer(id(100))).paths;
  const associated = (path) => path.skills.map(({ _id }) => _id).sort();
  let result = await read();
  assert.deepEqual(associated(result[0]), [analysis, shared, network].sort());
  assert.deepEqual(associated(result[1]), [analysis, shared]);

  await saveElectiveSkills(a, { skillIds: [shared, shared], previousSkillIds: [analysis, shared] });
  await assert.rejects(saveElectiveSkills(a, { skillIds: [], previousSkillIds: [analysis] }), { status: 409 });
  result = await read();
  assert.deepEqual(associated(result[0]), [shared, network]);
  assert.deepEqual(associated(result[1]), [shared]);
  assert.deepEqual(result[1].electives[0].skills.map(({ _id }) => _id), [shared]);

  await saveElectiveSkills(c, { skillIds: [analysis, shared], previousSkillIds: [] });
  assert.deepEqual(mappings.get(c).careerPathIds, []);
  await saveCareerElectives(first, { courseIds: [b, c], previousCourseIds: [a, b] });
  assert.deepEqual(mappings.get(a).careerPathIds, [second]);
  assert.deepEqual(mappings.get(a).skillIds, [shared]);
  result = await read();
  assert.deepEqual(associated(result[0]), [analysis, shared, network].sort());
  await saveCareerElectives(first, { courseIds: [c], previousCourseIds: [b, c] });
  result = await read();
  assert.deepEqual(associated(result[0]), [analysis, shared]);
  assert.deepEqual(mappings.get(b).skillIds, [shared, network]);
  assert.equal(paths[0].skillIds[0], manual);
});

test('independent catalogue edits normalize skill names and leave historic path skills alone', async ({ mock }) => {
  let existingName = '  Machine   Learning ';
  mock.method(Skill, 'exists', async ({ name }) => name.test(existingName));
  const create = mock.method(Skill, 'create', async () => ({}));
  await assert.rejects(saveSkill(undefined, { name: 'machine learning' }), { status: 409 });
  existingName = '';
  await saveSkill(undefined, { name: ' Pattern    Recognition ' });
  assert.deepEqual(create.mock.calls[0].arguments[0], { name: 'Pattern Recognition', nameKey: 'pattern recognition' });
  mock.method(CareerPath, 'findOne', () => ({
    collation() { return this; }, async lean() { return null; },
  }));
  const write = mock.method(CareerPath, 'updateOne', async () => ({ matchedCount: 1 }));
  await updateCareerPath(id(100), { name: 'Applied Data', description: 'Updated' });
  assert.deepEqual(write.mock.calls[0].arguments[1], { $set: { name: 'Applied Data', nameKey: 'applied data', description: 'Updated' } });
});
