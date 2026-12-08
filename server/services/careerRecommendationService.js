const Student = require('../models/Student');
const CourseResult = require('../models/CourseResult');
const CareerPath = require('../models/CareerPath');
const Skill = require('../models/Skill');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');

const objectIdPattern = /^[a-f\d]{24}$/i;
const NO_MATCH_MESSAGE =
  'No electives match this path and skill selection. Try other skills or discuss options with your advisor.';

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
  const skills = await Skill.find({ _id: { $in: uniqueIds }, active: true }).select('name').lean();
  const skillsById = new Map(skills.map((s) => [idOf(s), s]));
  const pathSkillIds = new Set(careerPath.skillIds.map(idOf));

  for (const id of uniqueIds) {
    if (!skillsById.has(id)) throw badRequest(`Unknown skill: ${id}`);
    if (!pathSkillIds.has(id)) throw badRequest(`Skill "${skillsById.get(id).name}" is not part of ${careerPath.name}.`);
  }

  return { careerPath, selectedSkills: uniqueIds.map((id) => skillsById.get(id)) };
}

// Step 2: what the student has studied, read from the database, never from the request.
async function loadStudentRecord(studentId) {
  const student = await Student.findById(studentId).select('major curriculum').populate('curriculum', 'requirements').lean();
  if (!student) throw badRequest('Only student accounts can get recommendations.');

  // The same rule the advising services use for a finished course.
  const results = await CourseResult.find({
    student: student._id,
    countsTowardCompletion: true,
    outcome: { $in: ['passed', 'exempt'] },
  }).select('course').lean();

  const curriculumCourseIds = student.curriculum
    ? new Set(student.curriculum.requirements.flatMap((r) => r.courseIds.map(idOf)))
    : null;

  return { major: student.major, curriculumCourseIds, completed: new Set(results.map((r) => idOf(r.course))) };
}

// Step 3: an elective is relevant if it is open to the student's major and, when the
// student has a curriculum, is part of it.
function isRelevantElective(course, record) {
  if (!course || course.courseType !== 'elective') return false;
  if (!(course.facultyMajor || []).includes(record.major)) return false;
  return !record.curriculumCourseIds || record.curriculumCourseIds.has(idOf(course));
}

// Step 6
function explain(matchedSkills, selectedSkills, careerPath) {
  if (!selectedSkills.length) return `Related to ${careerPath.name}`;
  const noun = selectedSkills.length === 1 ? 'skill' : 'skills';
  const names = matchedSkills.map((s) => s.name).join(', ');
  return `Covers ${matchedSkills.length} of your ${selectedSkills.length} selected ${noun}: ${names}`;
}

// Step 7: highest score first, then by course code. Scores are all null when no skills are selected.
function byScoreThenCode(a, b) {
  return (b.score ?? -1) - (a.score ?? -1) || a.code.localeCompare(b.code);
}

async function recommendElectives(studentId, body) {
  const { careerPath, selectedSkills } = await validateSelection(body);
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

  for (const mapping of mappings) {
    const course = mapping.course;
    if (!isRelevantElective(course, record) || record.completed.has(idOf(course))) continue;

    // Step 4: score by how many of the selected skills this course covers.
    const courseSkillIds = new Set(mapping.skillIds.map(idOf));
    const matchedSkills = selectedSkills.filter((s) => courseSkillIds.has(idOf(s)));
    if (selectedSkills.length && !matchedSkills.length) continue;
    const score = selectedSkills.length ? Math.round((100 * matchedSkills.length) / selectedSkills.length) : null;

    const item = {
      courseId: course._id,
      code: course.courseCode,
      name: course.name,
      score,
      matchedSkills: matchedSkills.map(nameRef),
      explanation: explain(matchedSkills, selectedSkills, careerPath),
    };

    // Step 5: prerequisites the student has not completed yet.
    const missingPrerequisites = (course.prerequisites || [])
      .filter((p) => !record.completed.has(idOf(p)))
      .map((p) => ({ code: p.courseCode, name: p.name }));

    if (missingPrerequisites.length) blocked.push({ ...item, missingPrerequisites });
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
