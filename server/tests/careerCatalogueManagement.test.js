const { test } = require('node:test');
const assert = require('node:assert/strict');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const {
  createCareerPath, updateCareerPath, saveSkill, deactivateSkill,
} = require('../services/careerCatalogueService');

const id = (value) => value.toString(16).padStart(24, '0');
const query = (result) => ({
  collation() { return this; },
  select() { return this; },
  populate() { return this; },
  session() { return this; },
  async lean() { return result; },
});

test('career path writes validate memberships, normalize duplicates and retain retired references', async ({ mock }) => {
  const activeSkill = { _id: id(1), name: 'Analysis', active: true };
  const retiredSkill = { _id: id(2), name: 'Legacy', active: false };
  const currentPath = { _id: id(3), name: 'Data', skillIds: [retiredSkill._id], active: true };
  mock.method(Skill, 'countDocuments', async ({ _id }) => _id.$in.filter((value) => value === activeSkill._id).length);
  mock.method(Skill, 'find', ({ _id }) => query(_id.$in.includes(retiredSkill._id) ? [retiredSkill] : []));
  mock.method(CareerPath, 'findOne', ({ name }) => query(!name || name.toLowerCase() === currentPath.name.toLowerCase() ? currentPath : null));
  const create = mock.method(CareerPath, 'create', async (fields) => ({ ...fields, _id: id(4) }));
  mock.method(CareerPath, 'findById', () => query({ _id: id(4), name: 'Applied Data', skillIds: [activeSkill] }));
  const update = mock.method(CareerPath, 'updateOne', async () => ({ matchedCount: 1 }));

  await assert.rejects(createCareerPath({ name: ' DATA ' }), { status: 409 });
  await assert.rejects(createCareerPath({ name: 'Applied Data', skillIds: [retiredSkill._id] }), { status: 400 });
  const created = await createCareerPath({ name: 'Applied Data', skillIds: [activeSkill._id, activeSkill._id] });
  assert.deepEqual(create.mock.calls[0].arguments[0].skillIds, [activeSkill._id]);
  assert.deepEqual(created.skills, [{ _id: activeSkill._id, name: 'Analysis' }]);

  await updateCareerPath(currentPath._id, { name: 'Data', description: ' Updated ', skillIds: [activeSkill._id] });
  assert.deepEqual(update.mock.calls[0].arguments[1].$set, {
    name: 'Data', nameKey: 'data', description: 'Updated', skillIds: [activeSkill._id, retiredSkill._id],
  });
});

test('skill writes update both sides of path membership in one transaction and retire without deleting', async ({ mock }) => {
  const skill = { _id: id(1), name: 'Analysis', active: true };
  const pathIds = [id(2), id(3)];
  const session = {
    async withTransaction(work) { return work(); },
    async endSession() {},
  };
  mock.method(Skill, 'startSession', async () => session);
  mock.method(Skill, 'findOne', ({ name }) => query(name.toLowerCase() === skill.name.toLowerCase() ? skill : null));
  mock.method(CareerPath, 'countDocuments', ({ _id }) => ({
    session(value) {
      assert.equal(value, session);
      return this;
    },
    async then(resolve) {
      return resolve(_id.$in.filter((item) => pathIds.includes(item)).length);
    },
  }));
  const create = mock.method(Skill, 'create', async (rows, options) => {
    assert.equal(options.session, session);
    return [{ ...rows[0], _id: id(4) }];
  });
  const updatePaths = mock.method(CareerPath, 'updateMany', async () => ({}));
  const updateSkill = mock.method(Skill, 'updateOne', async () => ({ matchedCount: 1 }));

  await assert.rejects(saveSkill(undefined, { name: ' ANALYSIS ', pathIds }), { status: 409 });
  await assert.rejects(saveSkill(undefined, { name: 'Routing', pathIds: [id(9)] }), { status: 400 });
  assert.equal(updatePaths.mock.calls.length, 0);

  await saveSkill(undefined, { name: 'Routing', pathIds });
  assert.equal(create.mock.calls.length, 1);
  const [add, remove] = updatePaths.mock.calls.map(({ arguments: args }) => args);
  assert.deepEqual(add, [{ active: true, _id: { $in: pathIds } }, { $addToSet: { skillIds: id(4) } }, { session }]);
  assert.deepEqual(remove, [{ active: true, _id: { $nin: pathIds }, skillIds: id(4) }, { $pull: { skillIds: id(4) } }, { session }]);

  await saveSkill(skill._id, { name: 'Data Analysis', pathIds: [] });
  assert.equal(updateSkill.mock.calls[0].arguments[1].$set.name, 'Data Analysis');
  await deactivateSkill(skill._id);
  assert.deepEqual(updateSkill.mock.calls[1].arguments, [{ _id: skill._id, active: true }, { $set: { active: false } }]);
});
