const CourseOffering = require('../models/CourseOffering');
const ElectiveSkillMapping = require('../models/ElectiveSkillMapping');
const Skill = require('../models/Skill');
const CareerPath = require('../models/CareerPath');
const { derivedSkillIdsByPath } = require('./derivedCareerSkills');
const { loadStudentRecord, isRelevantElective, electiveEligibility } = require('./careerRecommendationService');

async function loadCareerExplorer(studentId) {
  const [paths, skills, mappings, record] = await Promise.all([
    CareerPath.find({ active: true }).select('name description').sort({ name: 1 }).lean(),
    Skill.find({ active: true }).select('name').sort({ name: 1 }).lean(),
    ElectiveSkillMapping.find()
      .populate({
        path: 'course',
        select: 'courseCode name courseType facultyMajor prerequisites',
        populate: { path: 'prerequisites', select: 'courseCode name' },
      }).lean(),
    loadStudentRecord(studentId),
  ]);
  const published = new Set((await CourseOffering.distinct('course', {
    course: { $in: mappings.filter(({ course }) => course).map(({ course }) => course._id) },
    isPublished: true,
  })).map(String));
  const skillsById = new Map(skills.map((skill) => [String(skill._id), skill]));
  const derived = derivedSkillIdsByPath(mappings, skillsById);
  const electivesByPath = new Map(paths.map(({ _id }) => [String(_id), []]));

  for (const { course, careerPathIds, skillIds } of mappings) {
    if (course?.courseType !== 'elective') continue;
    const eligibility = isRelevantElective(course, record) && published.has(String(course._id))
      ? electiveEligibility(course, record)
      : null;
    const elective = {
      courseId: course._id,
      code: course.courseCode,
      name: course.name,
      skills: (skillIds || []).map((id) => skillsById.get(String(id))).filter(Boolean),
      eligibility,
    };
    for (const id of new Set((careerPathIds || []).map(String))) {
      electivesByPath.get(id)?.push(elective);
    }
  }

  return {
    skills,
    paths: paths.map((path) => ({
      ...path,
      skills: [...(derived.get(String(path._id)) || [])].map((id) => skillsById.get(id)),
      electives: electivesByPath.get(String(path._id)).sort((a, b) => a.code.localeCompare(b.code)),
    })),
  };
}

module.exports = { loadCareerExplorer };
