const { isObjectIdOrHexString } = require('mongoose');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const { derivedSkillIdsByPath } = require('./derivedCareerSkills');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');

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
  const description = descriptionOf(body);
  const skillIds = body?.skillIds === undefined ? [] : await validateIds(Skill, body.skillIds, 'skills');
  const duplicate = () => requestError(409, 'A career path with that name already exists.');
  if (await findByName(CareerPath, name)) throw duplicate();
  try {
    const created = await CareerPath.create({ name, nameKey: nameKey(name), description, skillIds });
    return pathResponse(skillIds.length ? await withActiveSkills(CareerPath.findById(created._id)) : created);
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

async function validateIds(model, ids, label, session) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !isObjectIdOrHexString(id))) {
    throw requestError(400, `Select valid ${label}.`);
  }
  const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
  if (!unique.length) return unique;
  const query = model.countDocuments({ _id: { $in: unique }, active: true });
  if (session) query.session(session);
  if (await query !== unique.length) throw requestError(400, `Select existing, active ${label}.`);
  return unique;
}

function descriptionOf(body) {
  const description = body?.description ?? '';
  if (typeof description !== 'string' || description.trim().length > 500) {
    throw requestError(400, 'Use up to 500 characters for the description.');
  }
  return description.trim();
}

async function getManagementCatalogue() {
  const [paths, skills, mappings, courses] = await Promise.all([
    CareerPath.find().select('name description active skillIds').sort({ name: 1 }).lean(),
    Skill.find().select('name active').sort({ name: 1 }).lean(),
    ElectiveSkillMapping.find().select('course careerPathIds skillIds updatedAt')
      .populate('course', 'courseCode name courseType').lean(),
    Course.find({ courseType: 'elective' }).select('courseCode name').sort({ courseCode: 1 }).lean(),
  ]);
  const active = new Set(skills.filter(({ active }) => active).map(({ _id }) => String(_id)));
  const derived = derivedSkillIdsByPath(mappings, active);
  return {
    paths: paths.map((path) => ({ ...path, derivedSkillIds: [...(derived.get(String(path._id)) || [])] })),
    skills,
    mappings: mappings.filter(({ course }) => course?.courseType === 'elective'),
    courses,
  };
}

async function updateCareerPath(pathId, body) {
  if (!isObjectIdOrHexString(pathId)) throw requestError(400, 'Choose a valid career path.');
  const name = readName(body?.name, 'career path');
  const description = descriptionOf(body);
  const skillIds = body?.skillIds === undefined ? null : await validateIds(Skill, body.skillIds, 'skills');
  const duplicate = () => requestError(409, 'A career path with that name already exists.');
  const existing = await findByName(CareerPath, name);
  if (existing && String(existing._id) !== pathId.toLowerCase()) throw duplicate();
  try {
    const filter = { _id: pathId, active: true };
    if (skillIds === null) {
      const result = await CareerPath.updateOne(filter, { $set: { name, nameKey: nameKey(name), description } }, { runValidators: true });
      if (!result.matchedCount) throw requestError(404, 'Active career path not found.');
      return;
    }
    const path = await CareerPath.findOne(filter).select('skillIds').lean();
    if (!path) throw requestError(404, 'Active career path not found.');
    const retired = await Skill.find({ _id: { $in: path.skillIds }, active: false }).select('_id').lean();
    const nextSkillIds = [...new Set([...skillIds, ...retired.map(({ _id }) => String(_id))])];
    const result = await CareerPath.updateOne({ ...filter, skillIds: path.skillIds },
      { $set: { name, nameKey: nameKey(name), description, skillIds: nextSkillIds } }, { runValidators: true });
    if (!result.matchedCount) throw requestError(409, 'This career path changed while you were editing. Reopen it and try again.');
  } catch (error) {
    if (error.code === 11000) throw duplicate();
    throw error;
  }
}

async function saveSkill(skillId, body) {
  if (skillId && !isObjectIdOrHexString(skillId)) throw requestError(400, 'Choose a valid skill.');
  const name = readName(body?.name, 'skill');
  const duplicate = () => requestError(409, 'A skill with that name already exists.');
  if (body?.pathIds === undefined) {
    const normalized = name.replace(/\s+/g, ' ');
    const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('^\\s*' + normalized.split(' ').map(escape).join('\\s+') + '\\s*$', 'i');
    const filter = skillId ? { name: pattern, _id: { $ne: skillId } } : { name: pattern };
    if (await Skill.exists(filter)) throw duplicate();
    const fields = { name: normalized, nameKey: nameKey(normalized) };
    try {
      if (!skillId) await Skill.create(fields);
      else {
        const result = await Skill.updateOne({ _id: skillId, active: true }, { $set: fields }, { runValidators: true });
        if (!result.matchedCount) throw requestError(404, 'Active skill not found.');
      }
      return;
    } catch (error) {
      if (error.code === 11000) throw duplicate();
      throw error;
    }
  }
  const session = await Skill.startSession();
  try {
    await session.withTransaction(async () => {
      const pathIds = await validateIds(CareerPath, body?.pathIds, 'career paths', session);
      const existing = await Skill.findOne({ name }).collation({ locale: 'en', strength: 2 }).session(session).lean();
      if (existing && String(existing._id) !== skillId?.toLowerCase()) throw duplicate();
      const fields = { name, nameKey: nameKey(name) };
      let id = skillId;
      if (skillId) {
        const result = await Skill.updateOne({ _id: skillId, active: true }, { $set: fields }, { session, runValidators: true });
        if (!result.matchedCount) throw requestError(404, 'Active skill not found.');
      } else {
        const [skill] = await Skill.create([fields], { session });
        id = skill._id;
      }
      await CareerPath.updateMany({ active: true, _id: { $in: pathIds } }, { $addToSet: { skillIds: id } }, { session });
      await CareerPath.updateMany({ active: true, _id: { $nin: pathIds }, skillIds: id }, { $pull: { skillIds: id } }, { session });
    });
  } catch (error) {
    if (error.code === 11000) throw duplicate();
    throw error;
  } finally {
    await session.endSession();
  }
}

async function deactivateSkill(skillId) {
  if (!isObjectIdOrHexString(skillId)) throw requestError(400, 'Choose a valid skill.');
  const result = await Skill.updateOne({ _id: skillId, active: true }, { $set: { active: false } });
  if (!result.matchedCount) throw requestError(404, 'Active skill not found.');
}

module.exports = {
  listCareerPaths, createCareerPath, addCareerPathSkill, removeCareerPath, removeCareerPathSkill,
  getManagementCatalogue, updateCareerPath, saveSkill, deactivateSkill,
};
