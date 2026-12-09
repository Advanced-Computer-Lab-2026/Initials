const Course = require('../models/Course');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const { electives, isCatalogueElective } = require('../config/careerElectives');

const isId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}

function readIds(values, label) {
  if (!Array.isArray(values) || values.some((id) => !isId(id))) {
    throw requestError(400, `Select valid ${label}.`);
  }
  return [...new Set(values.map((id) => id.toLowerCase()))];
}

async function findElective(courseId) {
  if (!isId(courseId)) throw requestError(400, 'Choose a valid course.');
  const course = await Course.findById(courseId).select('courseCode name courseType').lean();
  if (!course) throw requestError(404, 'Course not found.');
  if (!isCatalogueElective(course)) throw requestError(400, 'Only official catalogue electives can be mapped.');
  return course._id;
}

async function listElectiveCourses() {
  const courses = await Course.find({ courseType: 'elective', courseCode: { $in: electives.map(({ code }) => code) } })
    .select('courseCode name courseType').sort({ courseCode: 1 }).lean();
  return courses.filter(isCatalogueElective);
}

async function getMapping(courseId) {
  const course = await findElective(courseId);
  return await ElectiveSkillMapping.findOne({ course }).select('course careerPathIds skillIds').lean();
}

async function saveMapping(courseId, body) {
  const careerPathIds = readIds(body?.careerPathIds, 'career paths');
  const skillIds = readIds(body?.skillIds, 'skills');
  if (!careerPathIds.length) throw requestError(400, 'Select at least one career path.');

  const [course, paths, skills] = await Promise.all([
    findElective(courseId),
    CareerPath.find({ _id: { $in: careerPathIds }, active: true }).select('skillIds').lean(),
    Skill.find({ _id: { $in: skillIds }, active: true }).select('name').lean(),
  ]);
  if (paths.length !== careerPathIds.length) throw requestError(400, 'Select existing, active career paths.');
  if (skills.length !== skillIds.length) throw requestError(400, 'Select existing, active skills.');

  const allowed = new Set(paths.flatMap((path) => path.skillIds.map(String)));
  const outsidePath = skills.find((skill) => !allowed.has(String(skill._id)));
  if (outsidePath) {
    throw requestError(400, `Skill "${outsidePath.name}" does not belong to any selected career path.`);
  }

  const filter = { course };
  const update = { $set: { careerPathIds, skillIds } };
  const options = { returnDocument: 'after', runValidators: true };
  // The unique course index also protects the first save when two admins submit together.
  try {
    return await ElectiveSkillMapping.findOneAndUpdate(filter, update, { ...options, upsert: true })
      .select('course careerPathIds skillIds').lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return ElectiveSkillMapping.findOneAndUpdate(filter, update, options)
      .select('course careerPathIds skillIds').lean();
  }
}

module.exports = { listElectiveCourses, getMapping, saveMapping };
