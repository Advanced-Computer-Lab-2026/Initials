const Course = require('../models/Course');
const { electives, displacedDemoCourses } = require('../config/careerElectives');

function courseDefaults(semester) {
  return {
    creditHours: 4,
    lectureHours: 2,
    tutorialHours: 2,
    labHours: 0,
    recommendedSemester: semester,
    offeringSeason: [semester % 2 === 1 ? 'Winter' : 'Spring'],
  };
}

async function prepareCareerCatalogue() {
  const codes = electives.flatMap((course) => [course.code, ...course.prerequisites]);
  const courses = await Course.find({
    courseCode: { $in: [...codes, ...displacedDemoCourses.map((course) => course.demoCode)] },
  }).select('courseCode name courseType').lean();
  const byCode = new Map(courses.map((course) => [course.courseCode, course]));
  const moves = [];

  for (const elective of electives) {
    const existing = byCode.get(elective.code);
    if (!existing || (existing.name === elective.name && existing.courseType === 'elective')) continue;
    const demo = displacedDemoCourses.find((row) => row.code === elective.code && row.name === existing.name);
    if (existing.courseType !== 'elective' || !demo || byCode.has(demo.demoCode)) {
      throw new Error(`Catalogue code ${elective.code} is already used by ${existing.name}.`);
    }
    moves.push({ existing, demo });
  }

  return { byCode, moves };
}

async function moveDemoCourses(moves) {
  for (const { existing, demo } of moves) {
    const result = await Course.updateOne(
      { _id: existing._id, courseCode: demo.code, name: demo.name },
      { $set: { courseCode: demo.demoCode } },
    );
    if (!result.matchedCount && !await Course.exists({ _id: existing._id, courseCode: demo.demoCode })) {
      throw new Error(`Course ${demo.code} changed during the catalogue update. Run the seed again.`);
    }
  }
}

module.exports = { courseDefaults, prepareCareerCatalogue, moveDemoCourses };
