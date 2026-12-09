// Development-only data for Sprint 1 requirements 54-58.
// Adds academic history, transcript attempts, a current registration, remaining
// curriculum courses, and scheduling preferences to every advising student.
// Run seedCourses.js first so the shared course catalogue is available.
// Run with: npm run seed:academic-demo
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Course = require('../models/Course');
const CourseResult = require('../models/CourseResult');
const Curriculum = require('../models/Curriculum');
const Registration = require('../models/Registration');
const SchedulingPreference = require('../models/SchedulingPreference');
const Student = require('../models/Student');
const Term = require('../models/Term');

const COURSE_CODES = [
  'CSEN 102',
  'MATH 103',
  'CSEN 202',
  'MATH 203',
  'CSEN 301',
  'CSEN 501',
  'CSEN 603',
  'DMET 601',
  'DEMO CSEN 907',
  'DMET 905',
];

const TERM_DATA = [
  {
    academicYear: '2024-2025', season: 'Winter',
    termStart: '2024-09-22', termEnd: '2025-01-31',
    teachingStart: '2024-09-29', teachingEnd: '2025-01-10',
    advisingDeadline: '2024-09-15', scheduleSwapDeadline: '2024-10-10',
  },
  {
    academicYear: '2024-2025', season: 'Spring',
    termStart: '2025-02-09', termEnd: '2025-06-20',
    teachingStart: '2025-02-16', teachingEnd: '2025-05-30',
    advisingDeadline: '2025-02-02', scheduleSwapDeadline: '2025-03-02',
  },
  {
    academicYear: '2024-2025', season: 'Summer Round 1',
    termStart: '2025-07-06', termEnd: '2025-08-29',
    teachingStart: '2025-07-06', teachingEnd: '2025-08-15',
    advisingDeadline: '2025-06-29', scheduleSwapDeadline: '2025-07-13',
  },
  {
    academicYear: '2026-2027', season: 'Winter',
    termStart: '2026-09-27', termEnd: '2027-01-29',
    teachingStart: '2026-10-04', teachingEnd: '2027-01-08',
    advisingDeadline: '2026-12-31', scheduleSwapDeadline: '2026-10-18',
  },
];

function termDates(term) {
  return Object.fromEntries(Object.entries(term).map(([key, value]) => (
    ['academicYear', 'season'].includes(key) ? [key, value] : [key, new Date(`${value}T12:00:00.000Z`)]
  )));
}

async function upsertTerms() {
  const terms = new Map();
  for (const item of TERM_DATA) {
    const values = termDates(item);
    const term = await Term.findOneAndUpdate(
      { academicYear: values.academicYear, season: values.season },
      { $set: values },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    );
    terms.set(`${term.academicYear}:${term.season}`, term);
  }
  return terms;
}

async function upsertCurriculum(major, courses) {
  const majorCourse = major === 'DMET' ? courses.get('DMET 601') : courses.get('CSEN 603');
  const elective = major === 'DMET' ? courses.get('DMET 905') : courses.get('DEMO CSEN 907');
  const requirements = [
    {
      key: `${major.toLowerCase()}-foundation`,
      label: 'Foundation courses',
      courseIds: ['CSEN 102', 'MATH 103', 'CSEN 202', 'MATH 203', 'CSEN 301'].map((code) => courses.get(code)._id),
      requiredCount: 5,
    },
    {
      key: `${major.toLowerCase()}-major`,
      label: `${major} major courses`,
      courseIds: [courses.get('CSEN 501')._id, majorCourse._id],
      requiredCount: 2,
    },
    {
      key: `${major.toLowerCase()}-elective`,
      label: `${major} elective`,
      courseIds: [elective._id],
      requiredCount: 1,
    },
  ];

  return Curriculum.findOneAndUpdate(
    { name: `Sprint 1 Demo ${major} Curriculum` },
    { $set: { name: `Sprint 1 Demo ${major} Curriculum`, major, requirements } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
}

async function upsertResult(student, course, term, attemptNumber, examType, finalGrade, outcome, countsTowardCompletion) {
  await CourseResult.findOneAndUpdate(
    { student: student._id, course: course._id, term: term._id, attemptNumber, examType },
    { $set: { finalGrade, outcome, countsTowardCompletion } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
}

function preferencesFor(index) {
  const even = index % 2 === 0;
  return {
    preferredDays: even ? ['Sunday', 'Tuesday'] : ['Monday', 'Wednesday'],
    avoidedDays: even ? ['Thursday'] : ['Saturday'],
    preferredTimeRanges: even ? [{ from: '09:00', to: '13:00' }] : [{ from: '10:00', to: '15:00' }],
    avoidedTimeRanges: even ? [{ from: '16:00', to: '18:00' }] : [{ from: '08:00', to: '09:00' }],
    preferredGroups: [`G${(index % 4) + 1}`, `T${(index % 6) + 1}`],
    daysOff: even ? ['Friday'] : ['Thursday'],
    note: even
      ? 'Prefer compact teaching days because of the commute to campus.'
      : 'Prefer later sessions and avoid long gaps between classes.',
    priorityOrder: even
      ? ['daysOff', 'preferredTimeRanges', 'preferredDays', 'preferredGroups', 'avoidedTimeRanges', 'avoidedDays']
      : ['preferredDays', 'preferredGroups', 'avoidedDays', 'preferredTimeRanges', 'daysOff', 'avoidedTimeRanges'],
  };
}

async function seedStudent(student, index, courses, terms, curricula) {
  const winter = terms.get('2024-2025:Winter');
  const spring = terms.get('2024-2025:Spring');
  const summer = terms.get('2024-2025:Summer Round 1');
  const current = terms.get('2026-2027:Winter');

  await upsertResult(student, courses.get('CSEN 102'), winter, 1, 'regular', 1.7, 'passed', true);
  await upsertResult(student, courses.get('MATH 103'), winter, 1, 'regular', 2.0, 'passed', true);
  await upsertResult(student, courses.get('CSEN 202'), spring, 1, 'regular', 5.0, 'failed', false);
  await upsertResult(student, courses.get('CSEN 202'), spring, 2, 'first-makeup', 2.7, 'passed', true);
  await upsertResult(student, courses.get('MATH 203'), spring, 1, 'regular', 2.3, 'passed', true);
  await upsertResult(student, courses.get('CSEN 301'), summer, 1, 'regular', 5.0, 'failed', false);
  await upsertResult(student, courses.get('CSEN 301'), summer, 2, 'first-makeup', 5.0, 'failed', false);
  await upsertResult(student, courses.get('CSEN 301'), summer, 3, 'second-makeup', 3.0, 'passed', true);

  await Registration.findOneAndUpdate(
    { student: student._id, course: courses.get('CSEN 501')._id, term: current._id },
    { $set: { status: 'current' } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );

  const completedCodes = ['CSEN 102', 'MATH 103', 'CSEN 202', 'MATH 203', 'CSEN 301'];
  const completedHours = completedCodes.reduce((total, code) => total + courses.get(code).creditHours, 0);
  await Student.updateOne(
    { _id: student._id },
    { $set: {
      curriculum: curricula.get(student.major)._id,
      completedHours,
      gpa: student.gpa ?? Number((2.2 + (index % 6) * 0.25).toFixed(2)),
    } }
  );

  await SchedulingPreference.findOneAndUpdate(
    { student: student._id },
    { $set: preferencesFor(index) },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true, timestamps: true }
  );
}

async function seedAcademicDemoData() {
  const students = await Student.find({ studentType: 'Advising' }).sort({ studentId: 1 });
  if (students.length === 0) {
    console.log('No advising students found. Run the student seeds first.');
    return;
  }

  const courseDocs = await Course.find({ courseCode: { $in: COURSE_CODES } });
  const courses = new Map(courseDocs.map((course) => [course.courseCode, course]));
  const missing = COURSE_CODES.filter((code) => !courses.has(code));
  if (missing.length > 0) {
    throw new Error(`Missing catalogue courses: ${missing.join(', ')}. Run npm run seed:courses first.`);
  }

  const terms = await upsertTerms();
  const curricula = new Map();
  for (const major of ['CS', 'DMET']) curricula.set(major, await upsertCurriculum(major, courses));

  for (const [index, student] of students.entries()) {
    if (!curricula.has(student.major)) throw new Error(`Unsupported major ${student.major} for ${student.studentId}`);
    await seedStudent(student, index, courses, terms, curricula);
  }

  console.log(`Seeded requirements 54-58 demo data for ${students.length} advising students.`);
  console.log('Each student has completed/current/remaining courses, all transcript seasons and makeup attempts, and ranked preferences.');
}

async function run() {
  await connectDB();
  await seedAcademicDemoData();
}

if (require.main === module) {
  run()
    .catch((error) => {
      console.error(`Academic demo seeding failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { preferencesFor, seedAcademicDemoData };
