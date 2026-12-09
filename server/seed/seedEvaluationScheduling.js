// Test data for Sprint 3 feature 5 (team evaluation scheduling).
// Creates an isolated fixture in the CURRENT term: 3 staff, 10 students, 2 courses with weekly
// classes, processed schedules, and 3 evaluations in different states.
//
//   node seed/seedEvaluationScheduling.js          remove the old fixture, then create it again
//   node seed/seedEvaluationScheduling.js --remove only remove it
//
// Everything it creates is recognisable: emails start with "eval.", student IDs with "99-",
// courses are CSEN 790 / CSEN 791, rooms D4.101-D4.103 and H19, templates "EV-*".
// Every account's password is Eval@1234.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const Instructor = require('../models/Instructor');
const Term = require('../models/Term');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const Notification = require('../models/Notification');
const EvaluationEvent = require('../models/EvaluationEvent');
const EvaluationSlot = require('../models/EvaluationSlot');
const EvaluationTeam = require('../models/EvaluationTeam');
const EvaluationMember = require('../models/EvaluationMember');
const { generateSlotTimes, removeRoomClashes } = require('../services/evaluationScheduling');
const { cairoToDate } = require('../utils/cairoTime');

const PASSWORD = 'Eval@1234';
const EMAIL = /^eval\./;
const CODES = ['CSEN 790', 'CSEN 791'];
const ROOM = { eval1: 'D4.101', eval2: 'D4.102', tutorials: 'D4.103', hall: 'H19' };

// Evaluation days. Today is before all of them except E3, whose deadline has already passed.
const SUNDAY = '2026-12-13';
const THURSDAY = '2026-12-10';
const DEADLINE = cairoToDate('2026-12-12', '23:59');
const PASSED_DEADLINE = cairoToDate('2026-12-07', '23:59');

const STAFF = [
  { key: 'dr', fullName: 'Dr. Hoda Ramzy', email: 'eval.dr.hoda@guc.edu.eg', role: 'dr' },
  { key: 'ta', fullName: 'Amr Saleh', email: 'eval.ta.amr@guc.edu.eg', role: 'ta' },
  { key: 'outsider', fullName: 'Rania Fouad', email: 'eval.ta.rania@guc.edu.eg', role: 'ta' },
];

// t791: which CSEN 791 tutorial the student attends (null = not taking CSEN 791).
const STUDENTS = [
  { key: 'A1', fullName: 'Youssef Adel', studentId: '99-1001', takes790: true, t791: 'T1' },
  { key: 'A2', fullName: 'Salma Nabil', studentId: '99-1002', takes790: true, t791: 'T2' },
  { key: 'A3', fullName: 'Omar Khaled', studentId: '99-1003', takes790: true, t791: 'T4' },
  { key: 'B1', fullName: 'Mariam Tarek', studentId: '99-1004', takes790: true, t791: 'T4' },
  { key: 'B2', fullName: 'Karim Fathy', studentId: '99-1005', takes790: true, t791: null },
  { key: 'C1', fullName: 'Nour Hany', studentId: '99-1006', takes790: true, t791: 'T4' },
  { key: 'C2', fullName: 'Hassan Ali', studentId: '99-1007', takes790: true, t791: null },
  { key: 'D1', fullName: 'Farah Mostafa', studentId: '99-1008', takes790: true, t791: null },
  { key: 'D2', fullName: 'Ziad Samir', studentId: '99-1009', takes790: true, t791: null },
  { key: 'Z1', fullName: 'Laila Sami', studentId: '99-1010', takes790: false, t791: 'T3' },
];
const studentEmail = (s) => `eval.${s.fullName.split(' ')[0].toLowerCase()}@student.guc.edu.eg`;

async function removeFixture() {
  const users = await User.find({ email: EMAIL }).select('_id').lean();
  const userIds = users.map((u) => u._id);
  const courses = await Course.find({ courseCode: { $in: CODES } }).select('_id').lean();
  const offerings = await CourseOffering.find({ course: { $in: courses.map((c) => c._id) } }).select('slots').lean();
  const events = await EvaluationEvent.find({ courseOffering: { $in: offerings.map((o) => o._id) } }).select('_id').lean();
  const eventIds = events.map((e) => e._id);

  const removed = {
    evaluationMembers: (await EvaluationMember.deleteMany({ $or: [{ event: { $in: eventIds } }, { student: { $in: userIds } }] })).deletedCount,
    evaluationTeams: (await EvaluationTeam.deleteMany({ event: { $in: eventIds } })).deletedCount,
    evaluationSlots: (await EvaluationSlot.deleteMany({ event: { $in: eventIds } })).deletedCount,
    evaluationEvents: (await EvaluationEvent.deleteMany({ _id: { $in: eventIds } })).deletedCount,
    notifications: (await Notification.deleteMany({ recipient: { $in: userIds } })).deletedCount,
    schedules: (await StudentSchedule.deleteMany({ student: { $in: userIds } })).deletedCount,
    templates: (await ScheduleTemplate.deleteMany({ studyGroup: /^EV-/ })).deletedCount,
    classSlots: (await Slot.deleteMany({ _id: { $in: offerings.flatMap((o) => o.slots) } })).deletedCount,
    offerings: (await CourseOffering.deleteMany({ _id: { $in: offerings.map((o) => o._id) } })).deletedCount,
    courses: (await Course.deleteMany({ _id: { $in: courses.map((c) => c._id) } })).deletedCount,
    directory: (await Instructor.deleteMany({ email: EMAIL })).deletedCount,
    users: (await User.deleteMany({ _id: { $in: userIds } })).deletedCount,
  };
  return removed;
}

// Generates an event's slots exactly like POST /api/evaluations does (clash check included).
async function createEvent({ offering, createdBy, title, slotMinutes, minTeamSize, maxTeamSize, rooms, windows, registrationDeadline }) {
  const event = await EvaluationEvent.create({
    courseOffering: offering._id, term: offering.term, createdBy, title, slotMinutes,
    minTeamSize, maxTeamSize, rooms, windows, registrationDeadline,
  });
  const { usable } = await removeRoomClashes(generateSlotTimes({ windows, slotMinutes, rooms }), offering.term);
  const slots = await EvaluationSlot.insertMany(usable.map((slot) => ({ ...slot, event: event._id })));
  return { event, slots };
}

async function createTeam(event, members, slot = null) {
  const team = await EvaluationTeam.create({ event: event._id, leader: members[0]._id, members: members.map((m) => m._id), slot: slot?._id || null });
  await EvaluationMember.insertMany(members.map((m) => ({ event: event._id, team: team._id, student: m._id })));
  if (slot) await EvaluationSlot.updateOne({ _id: slot._id }, { team: team._id });
  return team;
}

const slotAt = (slots, room, day, time) => {
  const start = cairoToDate(day, time).getTime();
  const slot = slots.find((s) => s.room === room && s.start.getTime() === start);
  if (!slot) throw new Error(`No generated slot ${day} ${time} in ${room}`);
  return slot;
};

async function createFixture() {
  const term = await Term.findOne({ isCurrent: true });
  if (!term) throw new Error('No current term. Set one as current first.');
  for (const day of [SUNDAY, THURSDAY, '2026-12-14']) {
    const date = cairoToDate(day, '12:00');
    if (date < term.teachingStart || date > term.teachingEnd) throw new Error(`${day} is outside the teaching weeks of the current term`);
  }
  const clash = await Slot.exists({ room: { $in: Object.values(ROOM) } });
  if (clash) throw new Error(`Rooms ${Object.values(ROOM).join(', ')} are already used by other classes; pick other room codes.`);

  const password = await bcrypt.hash(PASSWORD, 10);
  const staff = {};
  for (const person of STAFF) {
    staff[person.key] = await User.create({ fullName: person.fullName, email: person.email, role: person.role, password, isActive: true });
    staff[person.key].directory = await Instructor.create({ fullName: person.fullName, email: person.email, staffType: person.role });
  }

  // The hours must match the sessions given below, or the schedule pages reject the schedule.
  const course = (courseCode, name, tutorialHours) => Course.create({
    courseCode, name, creditHours: 4, lectureHours: 2, tutorialHours, courseType: 'elective',
    facultyMajor: ['CS'], recommendedSemester: 9, offeringSeason: [term.season],
  });
  const c790 = await course('CSEN 790', 'Software Engineering Project', 0); // lecture only
  const c791 = await course('CSEN 791', 'Distributed Systems', 2); // lecture + one tutorial

  const slot = (type, groupNumber, day, startTime, endTime, room, instructor) =>
    Slot.create({ type, groupNumber, day, startTime, endTime, room, capacity: 30, instructor: instructor.directory._id });
  const classes = {
    L790: await slot('lecture', 1, 'Saturday', '08:00', '10:00', ROOM.hall, staff.dr),
    L791: await slot('lecture', 1, 'Saturday', '10:00', '12:00', ROOM.hall, staff.dr),
    T1: await slot('tutorial', 1, 'Sunday', '08:00', '10:00', ROOM.tutorials, staff.ta),
    T2: await slot('tutorial', 2, 'Sunday', '10:00', '12:00', ROOM.tutorials, staff.ta),
    // Taught in the first evaluation room, so evaluation slots on Monday 10:00-12:00 there are skipped.
    T3: await slot('tutorial', 3, 'Monday', '10:00', '12:00', ROOM.eval1, staff.ta),
    T4: await slot('tutorial', 4, 'Tuesday', '08:00', '10:00', ROOM.tutorials, staff.ta),
  };
  const o790 = await CourseOffering.create({ course: c790._id, term: term._id, instructors: [staff.dr.directory._id, staff.ta.directory._id], eligibleGroups: [{ major: 'CS', semester: 9 }], slots: [classes.L790._id] });
  const o791 = await CourseOffering.create({ course: c791._id, term: term._id, instructors: [staff.dr.directory._id, staff.ta.directory._id], eligibleGroups: [{ major: 'CS', semester: 9 }], slots: [classes.L791, classes.T1, classes.T2, classes.T3, classes.T4].map((s) => s._id) });

  const students = {};
  const assigned = new Map();
  for (const s of STUDENTS) {
    const student = await Student.create({
      fullName: s.fullName, email: studentEmail(s), password, isActive: true,
      studentId: s.studentId, studentType: 'Normal', major: 'CS', currentSemester: 9, gpa: 2.1, completedHours: 120,
    });
    students[s.key] = student;
    const courses = [];
    if (s.takes790) courses.push({ courseOffering: o790._id, lectureSlots: [classes.L790._id], tutorialSlots: [], labSlots: [], creditHours: 4 });
    if (s.t791) courses.push({ courseOffering: o791._id, lectureSlots: [classes.L791._id], tutorialSlots: [classes[s.t791]._id], labSlots: [], creditHours: 4 });
    const slotIds = courses.flatMap((c) => [...c.lectureSlots, ...c.tutorialSlots])
    slotIds.forEach((id) => assigned.set(String(id), (assigned.get(String(id)) || 0) + 1));
    const template = await ScheduleTemplate.create({ term: term._id, major: 'CS', semester: 9, studyGroup: `EV-${s.key}`, slots: slotIds });
    await StudentSchedule.create({
      student: student._id, term: term._id, template: template._id, studyGroup: `EV-${s.key}`, scheduleType: 'Standard',
      status: 'Processed', processedAt: new Date(), courses, totalCreditHours: courses.length * 4,
    });
  }
  for (const [id, count] of assigned) await Slot.updateOne({ _id: id }, { assignedCount: count });

  // E1: the main scenario. One room, so a free time means exactly one slot.
  const e1 = await createEvent({
    offering: o790, createdBy: staff.ta._id, title: 'Milestone 3 evaluation', slotMinutes: 30, minTeamSize: 2, maxTeamSize: 3,
    rooms: [ROOM.eval1], windows: [{ date: SUNDAY, startTime: '08:00', endTime: '12:30' }], registrationDeadline: DEADLINE,
  });
  // Team Beta is registered but has not booked.
  await createTeam(e1.event, [students.B1, students.B2]);

  // E2: another course. Nour's team already booked Sunday 10:30 here, so she is busy then in E1.
  const e2 = await createEvent({
    offering: o791, createdBy: staff.ta._id, title: 'Project milestone 1 evaluation', slotMinutes: 30, minTeamSize: 1, maxTeamSize: 3,
    rooms: [ROOM.eval2], windows: [{ date: SUNDAY, startTime: '10:00', endTime: '12:00' }], registrationDeadline: DEADLINE,
  });
  await createTeam(e2.event, [students.C1], slotAt(e2.slots, ROOM.eval2, SUNDAY, '10:30'));

  // E3: registration closed. Only staff can still change the booking of Team Delta.
  const e3 = await createEvent({
    offering: o790, createdBy: staff.dr._id, title: 'Milestone 2 evaluation', slotMinutes: 30, minTeamSize: 2, maxTeamSize: 3,
    rooms: [ROOM.eval1], windows: [{ date: THURSDAY, startTime: '12:00', endTime: '13:00' }], registrationDeadline: PASSED_DEADLINE,
  });
  await createTeam(e3.event, [students.D2, students.D1], slotAt(e3.slots, ROOM.eval1, THURSDAY, '12:00'));

  return { term: `${term.season} ${term.academicYear}`, e1: e1.event._id, e1Slots: e1.slots.length, e2: e2.event._id, e3: e3.event._id };
}

(async () => {
  await connectDB();
  try {
    const removed = await removeFixture();
    console.log('Removed old fixture:', removed);
    if (!process.argv.includes('--remove')) {
      const created = await createFixture();
      console.log('Created fixture:', created);
      console.log(`Password for every account: ${PASSWORD}`);
      console.log([...STAFF.map((s) => `${s.role.padEnd(7)} ${s.email}`), ...STUDENTS.map((s) => `student ${studentEmail(s)} (${s.studentId})`)].join('\n'));
    }
  } catch (error) {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
