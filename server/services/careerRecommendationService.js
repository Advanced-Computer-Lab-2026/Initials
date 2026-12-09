const Student = require('../models/Student');
const CourseResult = require('../models/CourseResult');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const { electives } = require('../config/careerElectives');

const objectIdPattern = /^[a-f\d]{24}$/i;
const catalogueByCode = new Map(electives.map((course) => [course.code, course]));
const NO_MATCH_MESSAGE = 'Your major’s catalogue has no electives mapped to this path.';

// An error the controller turns into a 400 { message } response.
function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

const idOf = (value) => String(value?._id ?? value);
const nameRef = (doc) => ({ _id: doc._id, name: doc.name });

// GET /api/career-paths: active paths with their active skills.
async function listCareerPaths() {
  const paths = await CareerPath.find({ active: true })
    .select('name description skillIds')
    .populate({ path: 'skillIds', match: { active: true }, select: 'name' })
    .sort({ name: 1 })
    .lean();

  return paths.map((p) => ({
    _id: p._id,
    name: p.name,
    description: p.description,
    // populate leaves null where a skill was filtered out by `match`.
    skills: (p.skillIds || []).filter(Boolean).map(nameRef),
  }));
}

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
  const skills = await Skill.find({ _id: { $in: [...new Set([...uniqueIds, ...pathSkillIds])] }, active: true }).select('name').lean();
  const skillsById = new Map(skills.map((s) => [idOf(s), s]));

  for (const id of uniqueIds) {
    if (!skillsById.has(id)) throw badRequest(`Unknown skill: ${id}`);
    if (!pathSkillIds.has(id)) throw badRequest(`Skill "${skillsById.get(id).name}" is not part of ${careerPath.name}.`);
  }

  return {
    careerPath,
    selectedSkills: uniqueIds.map((id) => skillsById.get(id)),
    activePathSkillIds: new Set([...pathSkillIds].filter((id) => skillsById.has(id))),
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
  }).select('course').lean();

  return { major: student.major, completed: new Set(results.map((r) => idOf(r.course))) };
}

// The major's catalogue includes electives outside the student's recorded requirements.
function isRelevantElective(course, record) {
  if (!course || course.courseType !== 'elective') return false;
  const catalogueCourse = catalogueByCode.get(course.courseCode);
  return catalogueCourse?.name === course.name && catalogueCourse.majors.includes(record.major)
    && (course.facultyMajor || []).includes(record.major);
}

// Step 7: highest score first, then by course code. Scores are all null when no skills are selected.
function byScoreThenCode(a, b) {
  return (b.score ?? -1) - (a.score ?? -1) || a.code.localeCompare(b.code);
}

async function recommendElectives(studentId, body) {
  const { careerPath, selectedSkills, activePathSkillIds } = await validateSelection(body);
  const record = await loadStudentRecord(studentId);

  const mappings = await ElectiveSkillMapping.find({ careerPathIds: careerPath._id })
    .populate({
      path: 'course',
      select: 'courseCode name courseType facultyMajor prerequisites',
      populate: { path: 'prerequisites', select: 'courseCode name' },
    })
    .lean();

  const eligible = [];
  const blocked = [];
  // Data Mining has a different catalogue code in each major. A passed result for
  // either code counts, including DMET results recorded under CSEN 911 before the import.
  const completedElectives = new Set(mappings
    .map(({ course }) => course)
    .filter((course) => course && record.completed.has(idOf(course)) && catalogueByCode.get(course.courseCode)?.name === course.name)
    .map((course) => course.name));

  for (const mapping of mappings) {
    const course = mapping.course;
    if (!isRelevantElective(course, record)) continue;
    const completed = completedElectives.has(course.name);

    // Only skills selectable for this path count toward the elective's match.
    const courseSkillIds = new Set(mapping.skillIds.map(idOf).filter((id) => activePathSkillIds.has(id)));
    const matchedSkills = selectedSkills.filter((s) => courseSkillIds.has(idOf(s)));
    const score = selectedSkills.length
      ? (courseSkillIds.size ? Math.round((100 * matchedSkills.length) / courseSkillIds.size) : 0)
      : null;

    const item = {
      courseId: course._id,
      code: course.courseCode,
      name: course.name,
      completed,
      score,
      matchedSkills: matchedSkills.map(nameRef),
      explanation: score === null
        ? `Related to ${careerPath.name}`
        : `${matchedSkills.length} of ${courseSkillIds.size} course skills matched`,
    };

    // Step 5: prerequisites the student has not completed yet.
    const missingPrerequisites = (course.prerequisites || [])
      .filter((p) => !record.completed.has(idOf(p)))
      .map((p) => ({ code: p.courseCode, name: p.name }));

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

module.exports = { listCareerPaths, recommendElectives, validateSelection };
