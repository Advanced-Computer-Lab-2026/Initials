const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');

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

async function findElective(courseId, requirePublished = true) {
  if (!isId(courseId)) throw requestError(400, 'Choose a valid course.');
  const course = await Course.findById(courseId).select('courseCode name courseType').lean();
  if (!course) throw requestError(404, 'Course not found.');
  if (course.courseType !== 'elective') throw requestError(400, 'Only courses marked as electives can be mapped.');
  if (requirePublished && !await CourseOffering.exists({ course: course._id, isPublished: true })) {
    throw requestError(409, 'Publish an offering for this elective before mapping it.');
  }
  return course._id;
}

async function listElectiveCourses() {
  const publishedCourses = await CourseOffering.distinct('course', { isPublished: true });
  return Course.find({ courseType: 'elective', _id: { $in: publishedCourses } })
    .select('courseCode name courseType').sort({ courseCode: 1 }).lean();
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

async function updatePathMapping(courseId, pathId, body) {
  if (!isId(pathId)) throw requestError(400, 'Choose a valid career path.');
  pathId = pathId.toLowerCase();
  const { action } = body || {};
  if (!['add', 'edit', 'remove'].includes(action)) throw requestError(400, 'Choose a valid mapping action.');
  const course = await findElective(courseId, action === 'add');
  const mapping = await ElectiveSkillMapping.findOne({ course }).lean();
  const pathIds = (mapping?.careerPathIds || []).map(String);
  const skillIds = (mapping?.skillIds || []).map(String);
  const conflict = () => requestError(409, 'This elective mapping changed. Refresh the catalogue and try again.');
  if ((mapping?.updatedAt?.toISOString() ?? '') !== (body.version ?? '')) throw conflict();
  if (pathIds.includes(pathId) === (action === 'add')) {
    throw requestError(409, action === 'add' ? 'This elective is already mapped to the career path.' : 'This elective is no longer mapped to the career path.');
  }

  const nextPathIds = action === 'remove' ? pathIds.filter((id) => id !== pathId)
    : action === 'add' ? [...pathIds, pathId] : pathIds;
  let nextSkillIds = skillIds;
  if (action !== 'remove') {
    const selected = readIds(body.skillIds, 'skills');
    const removed = new Set(readIds(body.removeSkillIds ?? [], 'skills to remove'));
    const [paths, skills] = await Promise.all([
      CareerPath.find({ _id: { $in: nextPathIds } }).select('active skillIds').lean(),
      Skill.find({ _id: { $in: selected }, active: true }).select('_id').lean(),
    ]);
    const path = paths.find(({ _id, active }) => String(_id) === pathId && active);
    if (!path) throw requestError(404, 'Active career path not found.');
    const allowed = new Set(path.skillIds.map(String));
    if (skills.length !== selected.length || selected.some((id) => !allowed.has(id))) {
      throw requestError(400, 'Select active skills associated with this career path.');
    }
    const otherSkills = new Set(paths.filter(({ _id }) => String(_id) !== pathId)
      .flatMap(({ skillIds }) => skillIds.map(String)));
    nextSkillIds = [...new Set([...skillIds.filter((id) => otherSkills.has(id) || !removed.has(id)), ...selected])];
  }

  if (!mapping) {
    try {
      await ElectiveSkillMapping.create({ course, careerPathIds: nextPathIds, skillIds: nextSkillIds });
      return;
    } catch (error) {
      if (error.code === 11000) throw conflict();
      throw error;
    }
  }
  const result = await ElectiveSkillMapping.updateOne(
    { _id: mapping._id, careerPathIds: mapping.careerPathIds, skillIds: mapping.skillIds, updatedAt: mapping.updatedAt ?? { $exists: false } },
    { $set: { careerPathIds: nextPathIds, skillIds: nextSkillIds } },
    { runValidators: true },
  );
  if (!result.matchedCount) throw conflict();
}

async function saveElectiveSkills(courseId, body) {
  const course = await findElective(courseId, false);
  const skillIds = readIds(body?.skillIds, 'skills');
  const expected = readIds(body?.previousSkillIds, 'previous skills');
  const count = await Skill.countDocuments({ _id: { $in: skillIds }, active: true });
  if (count !== skillIds.length) throw requestError(400, 'Select existing, active skills.');
  const conflict = () => requestError(409, 'Elective skills changed. Refresh the catalogue and try again.');
  const mapping = await ElectiveSkillMapping.findOne({ course }).select('skillIds').lean();
  if (mapping) {
    const stored = new Set(mapping.skillIds.map(String));
    if (stored.size !== expected.length || expected.some((id) => !stored.has(id))) throw conflict();
    const result = await ElectiveSkillMapping.updateOne({ _id: mapping._id, skillIds: mapping.skillIds }, { $set: { skillIds } });
    if (!result.matchedCount) throw conflict();
  } else {
    if (expected.length) throw conflict();
    try {
      await ElectiveSkillMapping.create({ course, skillIds });
    } catch (error) {
      if (error.code === 11000) throw conflict();
      throw error;
    }
  }
}

async function saveCareerElectives(pathId, body) {
  if (!isId(pathId)) throw requestError(400, 'Choose a valid career path.');
  const desired = readIds(body?.courseIds, 'electives');
  const expected = readIds(body?.previousCourseIds, 'previous electives');
  const session = await CareerPath.startSession();
  try {
    await session.withTransaction(async () => {
      // Serialize replacement of a path's course set, including concurrent additions of different courses.
      const path = await CareerPath.updateOne({ _id: pathId, active: true }, { $currentDate: { updatedAt: true } }, { session });
      if (!path.matchedCount) throw requestError(404, 'Active career path not found.');
      const current = await ElectiveSkillMapping.find({ careerPathIds: pathId }).select('course')
        .populate({ path: 'course', select: 'courseType', options: { session } }).session(session).lean();
      const present = new Set(current.filter(({ course }) => course?.courseType === 'elective').map(({ course }) => String(course._id)));
      if (present.size !== expected.length || expected.some((id) => !present.has(id))) {
        throw requestError(409, 'Career electives changed. Refresh the catalogue and try again.');
      }
      const add = desired.filter((id) => !present.has(id));
      const remove = expected.filter((id) => !desired.includes(id));
      const count = await Course.countDocuments({ _id: { $in: add }, courseType: 'elective' }).session(session);
      if (count !== add.length) throw requestError(400, 'Select existing electives.');
      if (remove.length) {
        await ElectiveSkillMapping.updateMany({ course: { $in: remove } }, { $pull: { careerPathIds: pathId } }, { session });
      }
      if (add.length) {
        await ElectiveSkillMapping.bulkWrite(add.map((course) => ({
          updateOne: {
            filter: { course },
            update: { $addToSet: { careerPathIds: pathId } },
            upsert: true,
          },
        })), { session });
      }
    });
  } catch (error) {
    if (error.code === 11000) throw requestError(409, 'An elective mapping changed. Refresh the catalogue and try again.');
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = { listElectiveCourses, getMapping, saveMapping, updatePathMapping, saveElectiveSkills, saveCareerElectives };
