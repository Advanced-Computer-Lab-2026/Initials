const { test } = require('node:test');
const assert = require('node:assert/strict');
const CareerPath = require('../models/CareerPath');
const CourseResult = require('../models/CourseResult');
const CourseOffering = require('../models/CourseOffering');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const Skill = require('../models/Skill');
const Student = require('../models/Student');
const { recommendElectives } = require('../services/careerRecommendationService');

test('path electives stay visible at 0% and scores measure coverage of required skills', async ({ mock }) => {
  const id = (number) => String(number).padStart(24, '0');
  const careerPathId = id(1);
  const skills = ['network security', 'sensor network security', 'cryptography'].map((name, index) => ({
    _id: id(index + 2),
    name,
  }));
  const [security, sensorSecurity, extraSkill] = skills.map(({ _id }) => _id);
  const inactiveSkill = id(5);
  const otherPathSkill = id(6);

  const query = (value) => ({
    select() { return this; },
    populate() { return this; },
    async lean() { return value; },
  });
  mock.method(CareerPath, 'findOne', () => query({
    _id: careerPathId, name: 'Cybersecurity', skillIds: [security, sensorSecurity, extraSkill, inactiveSkill],
  }));
  mock.method(Skill, 'find', ({ _id }) => query(skills.filter((skill) => _id.$in.includes(skill._id))));
  mock.method(Student, 'findById', () => query({ _id: id(7), major: 'CS' }));
  mock.method(CourseResult, 'find', () => query([]));
  const published = mock.method(CourseOffering, 'distinct', async () => [id(8)]);
  mock.method(ElectiveSkillMapping, 'find', () => query([{
    course: { _id: id(8), name: 'Sensor Networks', courseCode: 'CSEN 910', courseType: 'elective', facultyMajor: ['CS'] },
    skillIds: [security, sensorSecurity, inactiveSkill, otherPathSkill],
  }]));

  for (const [skillIds, expectedScore] of [
    [[], null],
    [[extraSkill], 0],
    [[security], 50],
    [[security, extraSkill], 50],
    [[security, sensorSecurity], 100],
    [[security, sensorSecurity, extraSkill], 100],
  ]) {
    const { eligible } = await recommendElectives(id(7), { careerPathId, skillIds });
    assert.equal(eligible[0].score, expectedScore);
  }

  CourseResult.find.mock.mockImplementation(() => query([{ course: id(8) }]));
  const { eligible } = await recommendElectives(id(7), { careerPathId, skillIds: [] });
  assert.equal(eligible[0].completed, true);
  published.mock.mockImplementation(async () => []);
  assert.deepEqual((await recommendElectives(id(7), { careerPathId, skillIds: [] })).eligible, []);
});
