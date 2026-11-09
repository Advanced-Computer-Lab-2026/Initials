// TEST DATA for whole-schedule swap requests (Reqs 35 and 36).
//
//   node seed/swapRequestTestSeed.js          creates the test data (removes an older copy first)
//   node seed/swapRequestTestSeed.js --clean  removes it again
//
// Everything is marked so it is removed exactly:
//   term      Summer Round 2 2026-2027, never marked as the current term. It is recognised as
//             test data by its offerings: a term is removed only if every offering in it is a test course.
//   courses   SWPT501, SWPT502, SWPT503 ("Swap Test ...")
//   students  "Swap Test ..." with emails swaptest.*@student.guc.edu.eg, password 1234
// Nothing else in the database is changed.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Term = require('../models/Term');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const WorkflowAction = require('../models/WorkflowAction');
const SwapRequest = require('../models/SwapRequest');

const TERM = { season: 'Summer Round 2', academicYear: '2026-2027' };
const COURSE_CODE = /^SWPT\d+$/;
const EMAIL = /^swaptest\..+@student\.guc\.edu\.eg$/;
const MAJOR = 'CS';
const SEMESTER = 5;
const PASSWORD = '1234';

const COURSES = [
  { courseCode: 'SWPT501', name: 'Swap Test Algorithms', lectureDay: 'Sunday', lectureTime: ['08:30', '10:00'] },
  { courseCode: 'SWPT502', name: 'Swap Test Databases', lectureDay: 'Sunday', lectureTime: ['10:15', '11:45'] },
  // Only tutorial 4 takes this course, so tutorial 4 never matches the others.
  { courseCode: 'SWPT503', name: 'Swap Test Networks', lectureDay: 'Sunday', lectureTime: ['12:00', '13:30'] },
];

// Each tutorial meets on its own day, so the four schedules look different.
const TUTORIALS = [
  { number: 1, day: 'Monday', courses: ['SWPT501', 'SWPT502'] },
  { number: 2, day: 'Tuesday', courses: ['SWPT501', 'SWPT502'] },
  { number: 3, day: 'Wednesday', courses: ['SWPT501', 'SWPT502'] },
  { number: 4, day: 'Thursday', courses: ['SWPT501', 'SWPT502', 'SWPT503'] },
];
const TUTORIAL_TIMES = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30']];

const STUDENTS = [
  { fullName: 'Swap Test Ahmed', email: 'swaptest.ahmed@student.guc.edu.eg', studentId: '99-9001', tutorial: 1 },
  { fullName: 'Swap Test Dalia', email: 'swaptest.dalia@student.guc.edu.eg', studentId: '99-9004', tutorial: 1 },
  { fullName: 'Swap Test Basma', email: 'swaptest.basma@student.guc.edu.eg', studentId: '99-9002', tutorial: 2 },
  { fullName: 'Swap Test Celine', email: 'swaptest.celine@student.guc.edu.eg', studentId: '99-9003', tutorial: 3 },
  { fullName: 'Swap Test Emad', email: 'swaptest.emad@student.guc.edu.eg', studentId: '99-9005', tutorial: 4 },
];

// The test term: one with this name whose offerings are all test courses.
// A real term with the same name has real offerings, so it is never picked.
async function findTestTermIds() {
  const testCourseIds = new Set(
    (await Course.find({ courseCode: COURSE_CODE }).select('_id').lean()).map((course) => String(course._id))
  );
  const termIds = [];
  for (const term of await Term.find(TERM).select('_id').lean()) {
    const offerings = await CourseOffering.find({ term: term._id }).select('course').lean();
    if (offerings.length > 0 && offerings.every((offering) => testCourseIds.has(String(offering.course)))) {
      termIds.push(term._id);
    }
  }
  return termIds;
}

async function clean() {
  const termIds = await findTestTermIds();
  const students = await Student.find({ email: EMAIL }).select('_id');
  const studentIds = students.map((student) => student._id);
  const offerings = await CourseOffering.find({ term: { $in: termIds } }).select('slots');
  const slotIds = offerings.flatMap((offering) => offering.slots);

  const removed = {
    swapRequests: (await SwapRequest.deleteMany({ $or: [{ student: { $in: studentIds } }, { completedBy: { $in: studentIds } }] })).deletedCount,
    workflowActions: (await WorkflowAction.deleteMany({ student: { $in: studentIds } })).deletedCount,
    schedules: (await StudentSchedule.deleteMany({ student: { $in: studentIds } })).deletedCount,
    students: (await Student.deleteMany({ _id: { $in: studentIds } })).deletedCount,
    templates: (await ScheduleTemplate.deleteMany({ term: { $in: termIds } })).deletedCount,
    lectureGroups: (await LectureGroup.deleteMany({ term: { $in: termIds } })).deletedCount,
    slots: (await Slot.deleteMany({ _id: { $in: slotIds } })).deletedCount,
    offerings: (await CourseOffering.deleteMany({ term: { $in: termIds } })).deletedCount,
    courses: (await Course.deleteMany({ courseCode: COURSE_CODE })).deletedCount,
    terms: (await Term.deleteMany({ _id: { $in: termIds } })).deletedCount,
  };
  console.log('Removed swap test data:', removed);
}

// Stop rather than overwrite anything that isn't swap test data.
async function checkNoClashes() {
  const clashes = [
    ...(await Term.find(TERM).select('season academicYear').lean()).map((term) => `term ${term.season} ${term.academicYear}`),
    ...(await Course.find({ courseCode: { $in: COURSES.map((c) => c.courseCode) } }).select('courseCode').lean()).map((c) => c.courseCode),
    ...(await Student.find({ studentId: { $in: STUDENTS.map((s) => s.studentId) } }).select('studentId').lean()).map((s) => s.studentId),
  ];
  if (clashes.length > 0) {
    throw new Error(`These already exist and are not swap test data: ${clashes.join(', ')}`);
  }
}

async function create() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const term = await Term.create({
    ...TERM,
    termStart: new Date(now - 7 * day),
    teachingStart: new Date(now - 7 * day),
    advisingDeadline: new Date(now - 7 * day),
    scheduleSwapDeadline: new Date(now + 30 * day),
    teachingEnd: new Date(now + 60 * day),
    termEnd: new Date(now + 60 * day),
    isCurrent: false,
  });

  const offeringByCode = new Map();
  const lectureSlotsByCode = new Map();
  const tutorialSlot = new Map(); // "SWPT501:1" -> slot

  for (const [index, info] of COURSES.entries()) {
    const course = await Course.create({
      courseCode: info.courseCode,
      name: info.name,
      creditHours: 4,
      lectureHours: 2,
      tutorialHours: 2,
      courseType: 'core',
      facultyMajor: [MAJOR],
      recommendedSemester: SEMESTER,
      offeringSeason: [TERM.season],
    });

    const lecture = await Slot.create({
      type: 'lecture', groupNumber: 1, day: info.lectureDay,
      startTime: info.lectureTime[0], endTime: info.lectureTime[1], room: 'H1 (test)', capacity: 200,
    });
    lectureSlotsByCode.set(info.courseCode, [lecture]);

    const slots = [lecture];
    for (const tutorial of TUTORIALS.filter((t) => t.courses.includes(info.courseCode))) {
      const [startTime, endTime] = TUTORIAL_TIMES[index];
      const slot = await Slot.create({
        type: 'tutorial', groupNumber: tutorial.number, day: tutorial.day,
        startTime, endTime, room: `C7.0${tutorial.number} (test)`, capacity: 30,
      });
      tutorialSlot.set(`${info.courseCode}:${tutorial.number}`, slot);
      slots.push(slot);
    }

    const offering = await CourseOffering.create({
      course: course._id,
      term: term._id,
      eligibleGroups: [{ major: MAJOR, semester: SEMESTER }],
      slots: slots.map((slot) => slot._id),
      isPublished: true,
    });
    offeringByCode.set(info.courseCode, { offering, course });
  }

  const lectureGroup = await LectureGroup.create({
    term: term._id, major: MAJOR, semester: SEMESTER, groupNumber: 1,
    lectureSlots: [...lectureSlotsByCode.values()].flat().map((slot) => slot._id),
    daysOff: ['Saturday'],
  });

  const templateByTutorial = new Map();
  for (const tutorial of TUTORIALS) {
    const slots = tutorial.courses.flatMap((code) => [...lectureSlotsByCode.get(code), tutorialSlot.get(`${code}:${tutorial.number}`)]);
    const template = await ScheduleTemplate.create({
      term: term._id, major: MAJOR, semester: SEMESTER, lectureGroup: lectureGroup._id,
      studyGroup: String(tutorial.number), slots: slots.map((slot) => slot._id), isPublished: true,
    });
    templateByTutorial.set(tutorial.number, template);
  }

  const password = await bcrypt.hash(PASSWORD, 10);
  const studentByEmail = new Map();
  const scheduleByEmail = new Map();
  for (const info of STUDENTS) {
    const student = await Student.create({
      fullName: info.fullName, email: info.email, password, studentId: info.studentId,
      studentType: 'Normal', major: MAJOR, currentSemester: SEMESTER, academicStanding: 'Good Academic Standing',
    });

    const tutorial = TUTORIALS.find((t) => t.number === info.tutorial);
    const courses = tutorial.courses.map((code) => ({
      courseOffering: offeringByCode.get(code).offering._id,
      lectureSlots: lectureSlotsByCode.get(code).map((slot) => slot._id),
      tutorialSlots: [tutorialSlot.get(`${code}:${tutorial.number}`)._id],
      labSlots: [],
      creditHours: offeringByCode.get(code).course.creditHours,
    }));

    studentByEmail.set(info.email, student);
    scheduleByEmail.set(info.email, await StudentSchedule.create({
      student: student._id, term: term._id, template: templateByTutorial.get(tutorial.number)._id,
      studyGroup: String(tutorial.number), status: 'Processed', courses,
      totalCreditHours: courses.reduce((sum, course) => sum + course.creditHours, 0),
      processedAt: new Date(),
    }));
    await WorkflowAction.create({ student: student._id, action: 'SCHEDULE_ASSIGNED', performedBy: { name: 'Swap test seed', role: 'system' } });
  }

  // Sample closed requests for Celine, so "My swap requests" (Req 38) can show the Completed and
  // Expired statuses, which can't be produced from the pages yet. They are history only:
  // the schedules are not actually swapped, and Celine can still submit a new request.
  const celine = studentByEmail.get('swaptest.celine@student.guc.edu.eg');
  const dalia = studentByEmail.get('swaptest.dalia@student.guc.edu.eg');
  const history = { student: celine._id, term: term._id, schedule: scheduleByEmail.get(celine.email)._id, major: MAJOR, semester: SEMESTER, currentGroup: '3', courseCodes: ['SWPT501', 'SWPT502'] };
  await SwapRequest.create([
    { ...history, desiredGroups: ['2'], status: 'Expired', statusChangedAt: new Date(now - 2 * day), createdAt: new Date(now - 5 * day) },
    { ...history, desiredGroups: ['1'], status: 'Completed', statusChangedAt: new Date(now - day), createdAt: new Date(now - 3 * day), completedBy: dalia._id, completedGroup: '1' },
  ]);

  console.log(`Created test term "${TERM.season} ${TERM.academicYear}" (swap deadline ${term.scheduleSwapDeadline.toDateString()})`);
  console.table(STUDENTS.map((s) => ({ name: s.fullName, email: s.email, tutorial: s.tutorial, password: PASSWORD })));
}

async function main() {
  await connectDB();
  await clean();
  if (process.argv.includes('--clean')) return;
  await checkNoClashes();
  await create();
}

main()
  .catch((error) => {
    console.error('Swap test seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
