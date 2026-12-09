const { isObjectIdOrHexString } = require('mongoose');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}

function readName(value, label) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 100) throw requestError(400, `Enter a ${label} name of 1 to 100 characters.`);
  return name;
}

const nameKey = (name) => name.toLocaleLowerCase('en');
const findByName = (model, name) => model.findOne({ name }).collation({ locale: 'en', strength: 2 }).lean();

const withActiveSkills = (query) => query
  .select('name description skillIds')
  .populate({ path: 'skillIds', match: { active: true }, select: 'name' })
  .lean();

function pathResponse({ _id, name, description, skillIds }) {
  return {
    _id,
    name,
    description,
    skills: (skillIds || []).filter(Boolean).map((skill) => ({ _id: skill._id, name: skill.name })),
  };
}

async function listCareerPaths() {
  const paths = await withActiveSkills(CareerPath.find({ active: true }).sort({ name: 1 }));
  return paths.map(pathResponse);
}

async function createCareerPath(body) {
  const name = readName(body?.name, 'career path');
  const description = body?.description ?? '';
  if (typeof description !== 'string' || description.trim().length > 500) {
    throw requestError(400, 'Use up to 500 characters for the description.');
  }
  const duplicate = () => requestError(409, 'A career path with that name already exists.');
  if (await findByName(CareerPath, name)) throw duplicate();
  try {
    return pathResponse(await CareerPath.create({ name, nameKey: nameKey(name), description: description.trim() }));
  } catch (error) {
    if (error.code === 11000) throw duplicate();
    throw error;
  }
}

async function findOrCreateSkill(name) {
  const existing = await findByName(Skill, name);
  if (existing) return existing;
  try {
    return await Skill.create({ name, nameKey: nameKey(name) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const created = await findByName(Skill, name);
    if (created) return created;
    throw error;
  }
}

async function addCareerPathSkill(pathId, body) {
  if (!isObjectIdOrHexString(pathId)) throw requestError(400, 'Choose a valid career path.');
  const name = readName(body?.name, 'skill');
  const filter = { _id: pathId, active: true };
  const unavailable = () => requestError(404, 'Active career path not found.');
  if (!await CareerPath.exists(filter)) throw unavailable();

  const skill = await findOrCreateSkill(name);
  if (!skill.active) throw requestError(409, 'A skill with that name already exists and is inactive.');

  const path = await withActiveSkills(CareerPath.findOneAndUpdate(
    filter, { $addToSet: { skillIds: skill._id } }, { returnDocument: 'after' },
  ));
  if (!path) throw unavailable();
  return pathResponse(path);
}

async function removeCareerPath(pathId) {
  if (!isObjectIdOrHexString(pathId)) throw requestError(400, 'Choose a valid career path.');
  const result = await CareerPath.updateOne({ _id: pathId }, { $set: { active: false } });
  if (!result.matchedCount) throw requestError(404, 'Career path not found.');
}

async function removeCareerPathSkill(pathId, skillId) {
  if (!isObjectIdOrHexString(pathId) || !isObjectIdOrHexString(skillId)) {
    throw requestError(400, 'Choose a valid career path and skill.');
  }
  const path = await withActiveSkills(CareerPath.findOneAndUpdate(
    { _id: pathId, active: true }, { $pull: { skillIds: skillId } }, { returnDocument: 'after' },
  ));
  if (!path) throw requestError(404, 'Active career path not found.');
  return pathResponse(path);
}

module.exports = { listCareerPaths, createCareerPath, addCareerPathSkill, removeCareerPath, removeCareerPathSkill };
