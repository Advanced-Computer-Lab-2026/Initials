const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const User = require('../models/User');
const Student = require('../models/Student');
const Instructor = require('../models/Instructor');
const Course = require('../models/Course');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const StudentSchedule = require('../models/StudentSchedule');
const CourseProject = require('../models/CourseProject');
const EvaluationEvent = require('../models/EvaluationEvent');
const EvaluationSlot = require('../models/EvaluationSlot');
const EvaluationTeam = require('../models/EvaluationTeam');
const Notification = require('../models/Notification');
const Room = require('../models/Room');
const { Slot } = require('../models/Slot');
const { finalizeProject, deliverNotifications } = require('../services/courseProjects');
const { processDueProjects, matchFreeSlots, reminderTime, scheduledEvaluations } = require('../services/projectEvaluations');
const { cairoToDate, cairoWeekday } = require('../utils/cairoTime');

const id = String;
const checked = (response, expected) => {
  assert.equal(response.status, expected, JSON.stringify(response.body));
  return response.body;
};

test('automatic matching reserves scarce conflict-free slots before assigning fallback slots', () => {
  const teams = ['flexible', 'only-a', 'only-b', 'no-free-slot'];
  const slots = ['a', 'b', 'c', 'd'];
  const free = { flexible: ['a', 'b', 'c'], 'only-a': ['a'], 'only-b': ['b'], 'no-free-slot': [] };
  const matches = matchFreeSlots(teams, slots, (team, slot) => free[team].includes(slot) ? [] : ['conflict']);
  assert.deepEqual(Object.fromEntries(matches), { a: 'only-a', b: 'only-b', c: 'flexible' });
  assert.equal(+reminderTime(cairoToDate('2026-12-20', '10:00')), +cairoToDate('2026-12-15', '10:00'));
});

test('project evaluation workflow, booking races, notifications, schedules and restart retries', {
  skip: !process.env.PROJECT_EVALUATION_TEST_MONGO_URI, timeout: 420_000,
}, async t => {
  // Never run writes against the application's configured database name.
  const dbName = 'init_eval_' + randomUUID().replaceAll('-', '').slice(0, 20);
  await mongoose.connect(process.env.PROJECT_EVALUATION_TEST_MONGO_URI, { dbName });
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all([CourseProject.init(), EvaluationEvent.init(), EvaluationSlot.init(), Notification.init()]);
  const secret = process.env.JWT_SECRET = randomUUID();
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  async function request(who, path, method = 'GET', body, resource = 'course-projects') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${resource}${path}`, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: who }, secret) },
    });
    return { status: response.status, body: await response.json() };
  }
  const dayMs = 86_400_000;
  const now = Date.now();
  const futureDay = new Date(now + 3 * dayMs).toISOString().slice(0, 10);
  const evalStart = cairoToDate(futureDay, '09:00');
  const evalEnd = cairoToDate(futureDay, '17:00');
  const term = await Term.create({
    season: 'Spring', academicYear: '2030-2031', termStart: new Date(now - dayMs),
    termEnd: new Date(now + 10 * dayMs), teachingStart: new Date(now - dayMs),
    teachingEnd: new Date(now + 10 * dayMs), advisingDeadline: new Date(now - dayMs),
    scheduleSwapDeadline: new Date(now - dayMs), isCurrent: true,
  });
  const roles = ['dr', 'ta', 'ta'];
  const staff = await User.create(roles.map((role, index) => ({
    role, fullName: `Staff ${index}`, email: `staff${index}@example.test`, password: 'test-fixture',
  })));
  const directory = await Instructor.create(staff.map(person => ({
    fullName: person.fullName, email: person.email, staffType: person.role,
  })));
  const course = await Course.create({
    courseCode: 'TEST 123', name: 'Evaluation Workflow', creditHours: 3, courseType: 'elective',
    facultyMajor: ['CS'], recommendedSemester: 4, offeringSeason: ['Spring'],
  });
  const offering = await CourseOffering.create({ course: course._id, term: term._id,
    instructors: directory.map(item => item._id), isPublished: true });
  await Room.create({ code: 'C7-203', building: 'C7', roomType: 'Classroom' });
  const students = Array.from({ length: 8 }, (_, index) => ({
    _id: new mongoose.Types.ObjectId(), role: 'student', isActive: true, fullName: `Student ${index}`,
    studentId: '66-' + (9990 + index), email: `student${index}@example.test`, password: 'test-fixture',
    [Student.schema.discriminatorMapping.key]: Student.schema.discriminatorMapping.value,
  }));
  await Student.collection.insertMany(students);
  const teachingSlot = await Slot.create({ day: cairoWeekday(evalStart), type: 'lab', groupNumber: 1,
    startTime: '10:00', endTime: '10:15', room: 'Different room', capacity: 20 });
  await StudentSchedule.create(students.map((student, index) => ({
    student: student._id, term: term._id, status: 'Processed', scheduleType: 'Advising',
    courses: [{ courseOffering: offering._id, creditHours: 3, labSlots: index % 2 ? [] : [teachingSlot._id] }],
    totalCreditHours: 3, processedAt: new Date(),
  })));

  const instructor = staff[0]._id;
  const create = { courseOfferingId: id(offering._id), title: 'Integrated project', teamSize: 2,
    formationDeadline: new Date(now + dayMs).toISOString(), evaluationStart: evalStart.toISOString(), evaluationEnd: evalEnd.toISOString() };
  checked(await request(instructor, '/', 'POST', { ...create, evaluationEnd: create.evaluationStart }), 400);
  checked(await request(instructor, '/', 'POST', { ...create, evaluationStart: create.formationDeadline }), 400);
  const { project: created } = checked(await request(instructor, '/', 'POST', create), 201);
  const projectId = created.id;
  const endpoint = '/' + projectId + '/evaluation';
  await CourseProject.updateOne({ _id: projectId }, { $set: {
    formationDeadline: new Date(now - 1), teams: students.filter((_, index) => index % 2 === 0)
      .map((student, index) => ({ owner: student._id, members: [student._id, students[index * 2 + 1]._id] })),
  } });
  await finalizeProject(projectId);
  await processDueProjects(new Date(reminderTime(evalStart).getTime() - 1));
  assert.equal(await Notification.countDocuments({ title: 'Create project evaluation slots' }), 0);
  await processDueProjects();
  const assigned = await CourseProject.findById(projectId);
  const byTa = staff.slice(1).map(person => assigned.teams.filter(team => id(team.evaluator) === id(person._id)));
  assert.deepEqual(byTa.map(teams => teams.length), [2, 2]);
  const [ta, otherTa] = staff.slice(1).map(item => item._id);
  const [a, b] = byTa[0];
  const other = byTa[1][0];
  assert.equal(await Notification.countDocuments({ title: 'Create project evaluation slots' }), 2);
  await processDueProjects();
  assert.deepEqual((await CourseProject.findById(projectId)).teams.map(item => id(item.evaluator)), assigned.teams.map(item => id(item.evaluator)));
  const before = checked(await request(a.members[0], endpoint), 200);
  assert.equal(before.slots.length, 0);
  assert.equal(before.students.length, 2);
  assert.equal(before.teams.length, 1);
  const slotsPath = endpoint + '/slots';
  const publish = (startTime, endTime) => ({ room: 'C7-203', slotMinutes: 15, windows: [{ date: futureDay, startTime, endTime }] });
  checked(await request(ta, slotsPath, 'POST', publish('10:00', '10:15')), 400);
  checked(await request(ta, slotsPath, 'POST', publish('08:00', '08:45')), 400);
  checked(await request(ta, slotsPath, 'POST', { ...publish('10:00', '11:00'), minAttendees: 0, maxAttendees: 2 }), 400);
  checked(await request(ta, slotsPath, 'POST', { ...publish('10:00', '11:00'), minAttendees: 1, maxAttendees: 3 }), 400);
  checked(await request(ta, slotsPath, 'POST', publish('10:00', '11:00')), 201);
  checked(await request(instructor, slotsPath, 'POST', { ...publish('11:00', '11:30'), evaluator: id(otherTa) }), 403);
  checked(await request(otherTa, slotsPath, 'POST', publish('10:00', '11:00')), 409);
  let result = checked(await request(a.members[0], endpoint + '?attendees=' + a.members.map(id).join(',')), 200);
  assert.deepEqual(result.slots.map(slot => slot.status), ['free', 'free', 'free', 'busy']);
  assert.equal(result.slots.at(-1).conflicts[0].type, 'lab');
  const [first, second, third, conflicting] = result.slots;
  result = checked(await request(a.members[1], endpoint + '?attendees=' + a.members[1]), 200);
  assert.equal(result.slots.find(slot => slot._id === conflicting._id).status, 'free');
  const path = endpoint + '/booking';
  const body = (slot, attendees) => ({ slotId: slot._id, attendees: attendees.map(id) });
  checked(await request(ta, path, 'POST', { ...body(first, a.members), teamId: id(a._id) }), 403);
  checked(await request(other.members[0], path, 'POST', body(first, other.members)), 409);
  checked(await request(a.members[0], path, 'POST', body(first, other.members)), 400);
  checked(await request(a.members[0], path, 'POST', body(conflicting, a.members)), 409);
  const crossTeam = await Promise.all([request(a.members[0], path, 'POST', body(first, a.members)),
    request(b.members[0], path, 'POST', body(first, b.members))]);
  assert.deepEqual(crossTeam.map(item => item.status).sort(), [200, 409]);
  const [booked, waiting] = crossTeam[0].status === 200 ? [a, b] : [b, a];
  checked(await request(ta, path, 'PATCH', { ...body(second, booked.members), teamId: id(booked._id) }), 403);
  assert.equal((await scheduledEvaluations(booked.members[1], [offering._id])).length, 1);
  const sameTeam = await Promise.all([request(waiting.members[0], path, 'POST', body(second, [waiting.members[0]])),
    request(waiting.members[1], path, 'POST', body(third, [waiting.members[0]]))]);
  assert.deepEqual(sameTeam.map(item => item.status).sort(), [200, 409]);
  const bookedByOther = sameTeam[0].status === 200 ? second : third;
  const free = sameTeam[0].status === 200 ? third : second;
  async function resetWaitingTeamFixture(slot) {
    await CourseProject.updateOne({ _id: projectId, 'teams._id': waiting._id },
      { $unset: { 'teams.$.evaluationBooking': '' } });
    await EvaluationSlot.updateOne({ _id: slot._id, projectTeam: waiting._id }, { $set: { projectTeam: null } });
  }
  checked(await request(booked.members[1], path, 'PATCH', body(free, booked.members)), 403);
  checked(await request(booked.members[0], path, 'PATCH', body(bookedByOther, booked.members)), 409);
  assert.equal(checked(await request(booked.members[1], endpoint), 200).teams[0].booking.slot, first._id);
  const moved = checked(await request(booked.members[0], path, 'PATCH', body(free, [booked.members[0]])), 200);
  assert.deepEqual(moved.booking.attendees.map(id), [id(booked.members[0])]);
  assert.equal((await scheduledEvaluations(booked.members[1], [offering._id])).length, 0);
  checked(await request(booked.members[0], path, 'DELETE'), 403);
  checked(await request(ta, path, 'DELETE', { teamId: id(waiting._id) }), 409);
  checked(await request(instructor, path, 'DELETE', { teamId: id(waiting._id) }), 403);
  checked(await request(instructor, path, 'PATCH', { ...body(free, waiting.members), teamId: id(waiting._id) }), 403);
  await resetWaitingTeamFixture(bookedByOther);
  checked(await request(instructor, path, 'POST', { ...body(first, waiting.members), teamId: id(waiting._id) }), 403);
  assert.equal((await scheduledEvaluations(waiting.members[0], [offering._id])).length, 0);

  const lecture = await Slot.create({ day: cairoWeekday(evalStart), type: 'lecture', groupNumber: 1,
    startTime: '10:15', endTime: '10:30', room: 'Different room', capacity: 20 });
  await StudentSchedule.updateOne({ student: waiting.members[0], 'courses.courseOffering': offering._id },
    { $push: { 'courses.$.lectureSlots': lecture._id } });
  await EvaluationSlot.updateOne({ _id: bookedByOther._id }, { $set: { closedReason: 'Test unavailable time' } });
  const priority = checked(await request(waiting.members[0], endpoint + '?attendees=' + waiting.members.map(id).join(',')), 200);
  assert.deepEqual(priority.slots.filter(slot => slot.bookable).map(slot => slot._id), [first._id]);
  checked(await request(waiting.members[0], path, 'POST', body(conflicting, waiting.members)), 409);
  const lectureBooking = checked(await request(waiting.members[0], path, 'POST', body(first, waiting.members)), 200);
  assert.equal(lectureBooking.booking.conflicts[0].type, 'lecture');
  await resetWaitingTeamFixture(first);
  await EvaluationSlot.updateOne({ _id: first._id }, { $set: { closedReason: 'Test unavailable time' } });
  const fallback = checked(await request(waiting.members[0], path, 'POST', body(conflicting, waiting.members)), 200);
  assert.equal(fallback.booking.conflicts[0].type, 'lab');
  await resetWaitingTeamFixture(conflicting);
  await StudentSchedule.updateOne({ student: waiting.members[0], 'courses.courseOffering': offering._id },
    { $pull: { 'courses.$.lectureSlots': lecture._id } });
  await EvaluationSlot.updateMany({ _id: { $in: [first._id, bookedByOther._id] } }, { $set: { closedReason: null } });

  await CourseProject.updateOne({ _id: projectId }, { $set: { evaluationStart: new Date(Date.now() - 1) } });
  checked(await request(waiting.members[0], path, 'POST', body(first, waiting.members)), 409);
  checked(await request(booked.members[0], path, 'DELETE'), 409);
  checked(await request(booked.members[0], path, 'PATCH', body(first, booked.members)), 409);
  await processDueProjects();
  const assignmentOverview = checked(await request(instructor, endpoint), 200);
  assert.equal(assignmentOverview.teams.length, 4);
  assert.ok(assignmentOverview.teams.every(team => team.evaluator));
  assert.equal(assignmentOverview.slots.length, 4);
  assert.equal(assignmentOverview.teams.find(team => team._id === id(booked._id)).booking.slot, free._id);
  const after = checked(await request(ta, endpoint), 200);
  assert.equal(after.teams.find(team => team._id === id(booked._id)).booking.slot, free._id);
  const automatic = after.teams.find(team => team._id === id(waiting._id)).booking;
  assert.equal(automatic.automatic, true);
  assert.equal(automatic.attendees.length, 2);
  assert.equal(automatic.conflicts.length, 0);
  assert.equal(checked(await request(otherTa, endpoint), 200).teams.filter(team => team.issue).length, 2);
  assert.equal((await scheduledEvaluations(waiting.members[1], [offering._id])).length, 1);
  checked(await request(ta, path, 'DELETE', { teamId: id(booked._id), replacementTimes: '   ' }), 400);
  const replacementTimes = 'Monday 13:00–13:15\nTuesday 10:30–10:45 Cairo time';
  checked(await request(ta, path, 'DELETE', { teamId: id(booked._id), replacementTimes }), 200);
  const outbox = await CourseProject.findById(projectId);
  await deliverNotifications(outbox);
  for (const member of booked.members) {
    const cancellation = await Notification.findOne({ recipient: member, title: 'Project evaluation cancelled' }).lean();
    assert.match(cancellation.message, /C7-203/);
    assert.ok(cancellation.message.includes(replacementTimes));
    assert.match(cancellation.message, /Contact your evaluator, Staff 1 at staff1@example\.test, and tell them which of these times work for you/);
  }
  const count = await Notification.countDocuments();
  await processDueProjects();
  await deliverNotifications(outbox);
  assert.equal(await Notification.countDocuments(), count);
  assert.equal(await Notification.countDocuments({ title: 'Project evaluation booking is open' }), 4);
  assert.equal(await Notification.countDocuments({ title: 'Team requires an evaluation booking' }), 4);
  assert.ok(await Notification.exists({ recipient: waiting.members[1], title: 'Project evaluation assigned' }));

  checked(await request(instructor, slotsPath, 'POST', { ...publish('11:00', '11:30'), evaluator: id(otherTa) }), 403);
  checked(await request(otherTa, slotsPath, 'POST', { ...publish('11:00', '11:30'), minAttendees: 2, maxAttendees: 2 }), 409);
  assert.equal(checked(await request(otherTa, endpoint), 200).slots.length, 0);

  const standalone = await EvaluationEvent.create({
    courseOffering: offering._id, term: term._id, createdBy: ta, title: 'Standalone demo', slotMinutes: 15,
    minTeamSize: 1, maxTeamSize: 2, rooms: ['C7-203'], windows: [{ date: futureDay, startTime: '12:00', endTime: '12:15' }],
    registrationDeadline: evalStart,
  });
  const legacyTeam = await EvaluationTeam.create({ event: standalone._id, leader: a.members[0], members: a.members });
  const legacySlot = await EvaluationSlot.create({ event: standalone._id, start: cairoToDate(futureDay, '12:00'),
    end: cairoToDate(futureDay, '12:15'), room: 'C7-203', team: legacyTeam._id });
  await EvaluationTeam.updateOne({ _id: legacyTeam._id }, { $set: { slot: legacySlot._id } });
  const cancelStandalone = (account, payload) => request(account, `/${standalone._id}/teams/${legacyTeam._id}/booking`,
    'DELETE', payload, 'evaluations');
  checked(await cancelStandalone(instructor, { replacementTimes }), 403);
  checked(await cancelStandalone(ta, { replacementTimes }), 409);
  await EvaluationEvent.updateOne({ _id: standalone._id }, { $set: { registrationDeadline: new Date(Date.now() - 1) } });
  checked(await cancelStandalone(ta, { replacementTimes: ' ' }), 400);
  checked(await cancelStandalone(ta, { replacementTimes }), 200);
  assert.equal((await EvaluationTeam.findById(legacyTeam._id)).slot, null);
  const legacyNotifications = await Notification.find({ recipient: { $in: a.members }, type: 'evaluation-cancelled' }).lean();
  assert.equal(legacyNotifications.length, a.members.length);
  assert.ok(legacyNotifications.every(note => note.message.includes(replacementTimes)
    && note.message.includes('tell them which of these times work for you')));
});
