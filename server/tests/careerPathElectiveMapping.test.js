const { test } = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const Mapping = require('../models/ElectiveSkillMapping');
const { updatePathMapping } = require('../services/electiveMappingService');

const id = (n) => n.toString(16).padStart(24, '0');
const query = (value) => ({ select() { return this; }, async lean() { return value; } });

test('scoped elective edits preserve shared and unrelated mappings, with safe unlink and optimistic locking', async ({ mock }) => {
  const [course, target, other, local, shared, foreign, unassigned, mappingId] = Array.from({ length: 8 }, (_, n) => id(n + 1));
  const paths = [
    { _id: target, active: true, skillIds: [local, shared] },
    { _id: other, active: true, skillIds: [shared, foreign] },
  ];
  const updatedAt = new Date('2026-01-01T10:00:00Z');
  let saved = { _id: mappingId, updatedAt, careerPathIds: [target, other], skillIds: [local, shared, foreign, unassigned] };
  const version = () => saved?.updatedAt?.toISOString() || '';
  mock.method(Course, 'findById', () => query({ _id: course, courseType: 'elective' }));
  mock.method(CourseOffering, 'exists', async () => true);
  mock.method(CareerPath, 'find', ({ _id }) => query(paths.filter((path) => _id.$in.includes(path._id))));
  mock.method(Skill, 'find', ({ _id }) => query(_id.$in.map((value) => ({ _id: value }))));
  mock.method(Mapping, 'findOne', () => query(saved));
  mock.method(Mapping, 'updateOne', async (filter, { $set }) => {
    assert.deepEqual(filter, { _id: mappingId, updatedAt: saved.updatedAt, careerPathIds: saved.careerPathIds, skillIds: saved.skillIds });
    saved = { ...$set, _id: mappingId, updatedAt: new Date(saved.updatedAt.getTime() + 1000) };
    return { matchedCount: 1 };
  });
  mock.method(Mapping, 'create', async (fields) => { saved = { ...fields, _id: mappingId, updatedAt }; });

  await assert.rejects(updatePathMapping(course, target, { action: 'edit', version: '', skillIds: [] }), { status: 409 });
  await assert.rejects(updatePathMapping(course, target, { action: 'add', version: version(), skillIds: [] }), { status: 409 });
  await assert.rejects(updatePathMapping(course, target, { action: 'edit', version: version(), skillIds: [foreign] }), { status: 400 });
  await updatePathMapping(course, target, { action: 'edit', version: version(), skillIds: [], removeSkillIds: [local, shared, foreign] });
  assert.deepEqual(saved.skillIds, [shared, foreign, unassigned]);
  await updatePathMapping(course, target, { action: 'edit', version: version(), skillIds: [], removeSkillIds: [unassigned] });
  assert.deepEqual(saved.skillIds, [shared, foreign]);

  await updatePathMapping(course, target, { action: 'remove', version: version() });
  assert.deepEqual(saved.careerPathIds, [other]);
  assert.deepEqual(saved.skillIds, [shared, foreign]);
  await updatePathMapping(course, other, { action: 'remove', version: version() });
  assert.deepEqual(saved.careerPathIds, []);
  assert.deepEqual(saved.skillIds, [shared, foreign]);

  saved = null;
  await updatePathMapping(course, target, { action: 'add', version: '', skillIds: [local, local] });
  assert.deepEqual(saved.careerPathIds, [target]);
  assert.deepEqual(saved.skillIds, [local]);
});
