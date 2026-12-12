const Student = require('../models/Student');
const CourseResult = require('../models/CourseResult');
const CourseOffering = require('../models/CourseOffering');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');

const objectIdPattern = /^[a-f\d]{24}$/i;
const DATA_MINING_CODES = new Set(['CSEN 911', 'DMET 911']);
const NO_MATCH_MESSAGE = 'Your major’s catalogue has no electives mapped to this path.';

// An error the controller turns into a 400 { message } response.
function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

const idOf = (value) => String(value?._id ?? value);
const nameRef = (doc) => ({ _id: doc._id, name: doc.name });

// Step 1: check the request body. Returns the path and the selected skills (in the order sent).
async function validateSelection(body) {
  const { careerPathId, skillIds } = body || {};

  if (typeof careerPathId !== 'string' || !objectIdPattern.test(careerPathId)) {
    throw badRequest('careerPathId must be a valid career path id.');
  }
  const careerPath = await CareerPath.findOne({ _id: careerPathId, active: true }).select('name skillIds').lean();
  if (!careerPath) throw badRequest('Unknown career path.');

  if (!Array.isArray(skillIds)) throw badRequest('skillIds must be an array (it may be empty).');
  for (const id of skillIds) {
    if (typeof id !== 'string' || !objectIdPattern.test(id)) throw badRequest(`Unknown skill: ${id}`);
  }

  // The same skill sent twice counts once.
  const uniqueIds = [...new Set(skillIds.map((id) => id.toLowerCase()))];
  const pathSkillIds = new Set(careerPath.skillIds.map(idOf));
  const skills = await Skill.find({ _id: { $in: uniqueIds }, active: true }).select('name').lean();
  const skillsById = new Map(skills.map((s) => [idOf(s), s]));

  for (const id of uniqueIds) {
    if (!skillsById.has(id)) throw badRequest(`Unknown skill: ${id}`);
    if (!pathSkillIds.has(id)) throw badRequest(`Skill "${skillsById.get(id).name}" is not part of ${careerPath.name}.`);
  }

  return {
    careerPath,
    selectedSkills: uniqueIds.map((id) => skillsById.get(id)),
  };
}

// Step 2: what the student has studied, read from the database, never from the request.
async function loadStudentRecord(studentId) {
  const student = await Student.findById(studentId).select('major').lean();
  if (!student) throw badRequest('Only student accounts can get recommendations.');

  // The same rule the advising services use for a finished course.
  const results = await CourseResult.find({
    student: student._id,
    countsTowardCompletion: true,
    outcome: { $in: ['passed', 'exempt'] },
  }).select('course').populate('course', 'courseCode').lean();

  return {
    major: student.major,
    completed: new Set(results.map((r) => idOf(r.course))),
    // Both catalogue codes count, including older DMET results recorded under CSEN 911.
    completedDataMining: results.some((r) => DATA_MINING_CODES.has(r.course?.courseCode)),
  };
}

// The major's catalogue includes electives outside the student's recorded requirements.
function electiveEligibility(course, record) {
  const completed = record.completed.has(idOf(course)) || (record.completedDataMining && DATA_MINING_CODES.has(course.courseCode));
  const missingPrerequisites = (course.prerequisites || [])
    .filter((p) => !record.completed.has(idOf(p)))
    .map((p) => ({ code: p.courseCode, name: p.name }));
  return { completed, missingPrerequisites };
}

function isRelevantElective(course, record) {
  return course?.courseType === 'elective' && (course.facultyMajor || []).includes(record.major);
}

// Step 7: highest score first, then by course code. Scores are all null when no skills are selected.
function byScoreThenCode(a, b) {
  return (b.score ?? -1) - (a.score ?? -1) || a.code.localeCompare(b.code);
}

async function recommendElectives(studentId, body) {
  const { careerPath, selectedSkills } = await validateSelection(body);
  const record = await loadStudentRecord(studentId);
  const selectedSkillIds = new Set(selectedSkills.map(idOf));
  const unselectedPathSkills = await Skill.find({
    _id: { $in: careerPath.skillIds.filter((id) => !selectedSkillIds.has(idOf(id))) },
    active: true,
  }).select('name').lean();

  const mappings = await ElectiveSkillMapping.find({ careerPathIds: careerPath._id })
    .populate({
      path: 'course',
      select: 'courseCode name courseType facultyMajor prerequisites',
      populate: { path: 'prerequisites', select: 'courseCode name' },
    })
    .lean();
  const relevantMappings = mappings.filter(({ course }) => isRelevantElective(course, record));
  const publishedCourses = new Set((await CourseOffering.distinct('course', {
    course: { $in: relevantMappings.map(({ course }) => course._id) },
    isPublished: true,
  })).map(idOf));

  const eligible = [];
  const blocked = [];
  for (const mapping of relevantMappings) {
    const course = mapping.course;
    if (!publishedCourses.has(idOf(course))) continue;
    const { completed, missingPrerequisites } = electiveEligibility(course, record);

    const courseSkillIds = new Set(mapping.skillIds.map(idOf));
    const matchedSkills = selectedSkills.filter((s) => courseSkillIds.has(idOf(s)));
    const missingSkills = unselectedPathSkills.filter((skill) => courseSkillIds.has(idOf(skill)));
    const requiredSkillCount = matchedSkills.length + missingSkills.length;
    const score = selectedSkills.length && requiredSkillCount
      ? Math.round((100 * matchedSkills.length) / requiredSkillCount)
      : null;

    const item = {
      courseId: course._id,
      code: course.courseCode,
      name: course.name,
      completed,
      score,
      matchedSkills: matchedSkills.map(nameRef),
      missingSkills: missingSkills.map(nameRef),
      explanation: score === null
        ? `Related to ${careerPath.name}`
        : `${matchedSkills.length} of ${requiredSkillCount} required skills matched`,
    };

    if (!completed && missingPrerequisites.length) blocked.push({ ...item, missingPrerequisites });
    else eligible.push(item);
  }

  eligible.sort(byScoreThenCode);
  blocked.sort(byScoreThenCode);

  const response = {
    careerPath: nameRef(careerPath),
    selectedSkills: selectedSkills.map(nameRef),
    eligible,
    blocked,
  };
  // Step 8
  if (!eligible.length && !blocked.length) response.message = NO_MATCH_MESSAGE;
  return response;
}

module.exports = { recommendElectives, validateSelection, loadStudentRecord, isRelevantElective, electiveEligibility };
