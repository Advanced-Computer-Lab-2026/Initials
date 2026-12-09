// Loads the CS and DMET study plan into the course catalogue.
// REPLACES the catalogue: courses in the plan are created or overwritten by course code
// (keeping their id, so existing course offerings still point at them) and every other
// course is deleted, unless a course offering still uses it.
// Run with: node seed/seedCourses.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { electives } = require('../config/careerElectives');
const { courseDefaults, prepareCareerCatalogue, moveDemoCourses } = require('./careerCatalogue');

const BOTH = ['CS', 'DMET'];
const CS = ['CS'];
const DMET = ['DMET'];

// [code, name, lecture hours, tutorial hours, lab hours, majors, prerequisite codes, type]
// Two hours make one weekly session. Credit hours are the total of the three.
const PLAN = {
  1: [
    ['CSEN 102', 'Introduction to Computer Science', 2, 2, 2, BOTH],
    ['MATH 103', 'Maths', 4, 4, 0, BOTH],
    ['CHEMp 102', 'Chemistry', 0, 0, 2, BOTH],
    ['CHEMt 102', 'Chemistry', 2, 2, 0, BOTH],
    ['PHYS 101', 'Physics', 3, 2, 0, BOTH],
    ['EDPT 201', 'Production Technology', 1, 2, 0, BOTH],
    // The plan lists the language courses with total hours only; they are stored as tutorial hours.
    ['AS 102', 'English for Academic Purposes', 0, 2, 0, BOTH, [], 'huma'],
    ['SM 101', 'Scientific Methods', 0, 2, 0, BOTH, [], 'huma'],
    ['DE 101', 'German 1', 0, 4, 0, BOTH, [], 'huma'],
  ],
  2: [
    ['MATH 203', 'Mathematics I', 4, 4, 0, BOTH, ['MATH 103']],
    ['PHYS 202', 'Physics II', 3, 2, 0, BOTH, ['PHYS 101']],
    ['CSEN 202', 'Introduction to Computer Programming', 2, 2, 2, BOTH, ['CSEN 102']],
    ['ENGD 301', 'Engineering Drawing & Design', 1, 2, 0, BOTH],
    ['ELCT 201', 'Digital Logic Design', 2, 2, 0, BOTH],
    ['DE 202', 'German 2', 0, 4, 0, BOTH, ['DE 101'], 'huma'],
  ],
  3: [
    ['MATH 301', 'Mathematics III', 4, 4, 0, BOTH, ['MATH 103', 'MATH 203']],
    ['PHYSp 301', 'Physics III (p)', 0, 0, 2, BOTH],
    ['PHYSt 301', 'Physics III (t)', 3, 2, 0, BOTH, ['PHYS 101', 'PHYS 202']],
    ['ELCT 301', 'Electric Circuits I', 2, 2, 2, BOTH],
    ['CSEN 301', 'Data Structures and Algorithms', 2, 2, 2, BOTH, ['CSEN 102', 'CSEN 202']],
    ['DE 303', 'German 3', 0, 4, 0, BOTH, ['DE 202'], 'huma'],
  ],
  4: [
    ['MATH 401', 'Mathematics IV Probability and Statistics', 2, 2, 0, BOTH, ['MATH 103', 'MATH 203', 'MATH 301']],
    ['CSEN 403', 'Concepts of Programming Languages', 2, 2, 0, BOTH, ['CSEN 202']],
    ['CSIS 402', 'Computer Organization and System Programming', 2, 2, 0, BOTH, ['ELCT 201']],
    ['CSEN 401', 'Computer Programming Lab', 2, 0, 2, BOTH, ['CSEN 202', 'CSEN 301']],
    ['ELCT 401', 'Electric Circuits II', 2, 2, 2, BOTH, ['ELCT 301']],
    ['COMM 401', 'Signal and System Theory', 2, 2, 2, BOTH, ['MATH 103']],
    ['CPS 402', 'Communication and Presentation Skills', 0, 2, 0, BOTH, [], 'huma'],
    ['RPW 401', 'Research Paper Writing', 0, 2, 0, BOTH, [], 'huma'],
    ['DE 404', 'German 4', 0, 4, 0, BOTH, ['DE 303'], 'huma'],
  ],
  5: [
    ['MATH 501', 'Mathematics V (Discrete Math)', 2, 2, 0, BOTH],
    ['DMET 501', 'Introduction to Media Engineering', 2, 2, 0, BOTH, ['CSEN 202']],
    ['CSEN 501', 'Data Base I', 2, 2, 2, BOTH],
    ['CSEN 503', 'Introduction to Communication Networks', 2, 2, 0, BOTH, ['CSEN 301']],
    ['CSEN 605', 'Digital System Design', 2, 2, 0, BOTH],
    ['CSEN 502', 'Theory of Computation', 4, 2, 0, CS, ['CSEN 202']],
    // DMET takes it in semester 5 and CS in semester 7; a course has one recommended semester.
    ['DMET 502', 'Computer Graphics', 2, 2, 2, BOTH, ['CSEN 202', 'CSEN 301']],
  ],
  6: [
    ['CSEN 601', 'Computer System Architecture', 2, 2, 2, BOTH, ['ELCT 201', 'CSIS 402']],
    ['CSEN 602', 'Operating Systems', 2, 2, 0, BOTH, ['CSEN 301']],
    ['MNGT 601', 'Introduction to Management', 2, 0, 0, BOTH, [], 'huma'],
    ['DMET 602', 'Network and Media lab', 2, 0, 2, BOTH, ['CSEN 503']],
    ['CSEN 603', 'Software Engineering', 2, 0, 2, CS],
    ['CSEN 604', 'Data Bases II', 2, 0, 2, CS, ['CSEN 501']],
    ['DMET 601', 'Web Technologies and Usability', 2, 0, 2, DMET, ['CSEN 202']],
    ['DMET 603', 'Digital Signal Processing', 2, 2, 0, DMET, ['COMM 401']],
  ],
  7: [
    ['CSEN 701', 'Embedded System Architecture', 3, 2, 0, BOTH],
    ['CSEN 703', 'Analysis and Design of Algorithms', 2, 2, 0, CS],
    ['CSEN 702', 'Microprocessors', 3, 2, 0, CS, ['CSEN 601']],
    ['CSEN 704', 'Advanced Computer Lab', 0, 0, 4, CS],
    ['DMET 702', 'Visualization and Animation', 3, 2, 2, DMET, ['CSEN 202', 'CSEN 301', 'DMET 502']],
    ['DMET 703', 'Video and Audio Technology', 2, 2, 0, DMET, ['DMET 603']],
    ['DMET 704', 'Multimedia & Networking', 2, 2, 0, DMET, ['CSEN 503']],
    ['DMET 706', 'Advanced Media Lab', 0, 0, 4, DMET],
  ],
  9: [
    ['DMET 901', 'Computer Vision', 2, 2, 0, BOTH, ['DMET 502']],
    ['CSEN 901', 'Artificial Intelligence', 2, 2, 0, CS, ['CSEN 301']],
    ['CSEN 903', 'Advanced Computer Lab', 0, 0, 4, CS],
    ['DMET 902', 'Advanced Video Processing', 2, 2, 0, DMET, ['DMET 603', 'DMET 703']],
    ['DMET 904', 'Advanced Media Lab', 0, 0, 4, DMET],
    // Generated electives used by the existing demo data.
    ['DEMO CSEN 907', 'Machine Learning', 2, 2, 0, BOTH, ['CSEN 301'], 'elective'],
    ['DEMO CSEN 909', 'Cloud Computing', 2, 2, 0, BOTH, ['CSEN 503'], 'elective'],
    ['DMET 905', 'Game Development', 2, 2, 0, BOTH, ['DMET 502'], 'elective'],
    ['DMET 907', 'Human Computer Interaction', 2, 2, 0, BOTH, [], 'elective'],
  ],
  10: [
    ['HUMA 1001', 'Project Management', 2, 2, 0, BOTH, [], 'huma'],
    ['CSEN 1001', 'Computer and Network Security', 2, 2, 0, CS],
    ['CSEN 1002', 'Advanced Computer Lab', 0, 0, 4, CS],
    ['CSEN 1003', 'Compiler', 2, 2, 0, CS, ['CSEN 502']],
    ['DMET 1001', 'Image Processing', 2, 2, 0, DMET, ['DMET 603']],
    ['DMET 1002', 'Advanced Media Lab', 0, 0, 4, DMET],
    ['DMET 1003', 'Audio and Acoustics', 2, 2, 0, DMET, ['DMET 603', 'COMM 401']],
    ['DEMO CSEN 1005', 'Natural Language Processing', 2, 2, 0, BOTH, ['CSEN 301'], 'elective'],
    ['CSEN 1007', 'Distributed Systems', 2, 2, 0, BOTH, ['CSEN 602'], 'elective'],
    ['CSEN 1009', 'Software Testing', 2, 2, 0, BOTH, ['CSEN 603'], 'elective'],
    ['DMET 1005', 'Virtual Reality', 2, 2, 0, BOTH, ['DMET 502'], 'elective'],
    ['DMET 1007', '3D Modelling', 2, 2, 0, BOTH, ['DMET 502'], 'elective'],
  ],
};

async function seedCourses() {
  await connectDB();

  const planRows = Object.entries(PLAN).flatMap(([semester, courses]) =>
    courses.map(([courseCode, name, lectureHours, tutorialHours, labHours, facultyMajor, prerequisites = [], courseType = 'core']) => ({
      courseCode,
      name,
      lectureHours,
      tutorialHours,
      labHours,
      creditHours: lectureHours + tutorialHours + labHours,
      courseType,
      facultyMajor,
      recommendedSemester: Number(semester),
      // English courses run in both seasons, regardless of semester parity.
      offeringSeason: ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'].includes(courseCode)
        ? ['Winter', 'Spring']
        : [Number(semester) % 2 === 1 ? 'Winter' : 'Spring'],
      prerequisiteCodes: prerequisites,
    }))
  );
  const electiveRows = electives.map(({ code, name, majors, semester, prerequisites }) => ({
    ...courseDefaults(semester),
    courseCode: code,
    name,
    courseType: 'elective',
    facultyMajor: majors,
    prerequisiteCodes: prerequisites,
  }));
  const rows = [...planRows, ...electiveRows];

  const catalogue = await prepareCareerCatalogue();
  await moveDemoCourses(catalogue.moves);

  const planCodes = rows.map((row) => row.courseCode);
  const inUse = await CourseOffering.distinct('course');
  const removed = await Course.deleteMany({ courseCode: { $nin: planCodes }, _id: { $nin: inUse } });
  const kept = await Course.find({ courseCode: { $nin: planCodes } }).select('courseCode').lean();

  await Course.bulkWrite(
    rows.map(({ prerequisiteCodes, ...course }) => ({
      updateOne: { filter: { courseCode: course.courseCode }, update: { $set: { ...course, prerequisites: [] } }, upsert: true },
    }))
  );

  const created = await Course.find({ courseCode: { $in: planCodes } }).select('courseCode').lean();
  const idByCode = new Map(created.map((course) => [course.courseCode, course._id]));
  for (const row of rows.filter((item) => item.prerequisiteCodes.length > 0)) {
    await Course.updateOne(
      { courseCode: row.courseCode },
      { $set: { prerequisites: row.prerequisiteCodes.map((code) => idByCode.get(code)) } }
    );
  }

  console.log(`Catalogue now has ${created.length} study-plan courses; removed ${removed.deletedCount} other course(s)`);
  if (kept.length > 0) {
    console.log(`Kept because a course offering uses them: ${kept.map((course) => course.courseCode).join(', ')}`);
  }
}

seedCourses()
  .catch((err) => {
    console.error('Course seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
