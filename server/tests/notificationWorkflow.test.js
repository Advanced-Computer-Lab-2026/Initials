const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const notifications = require('../services/notificationDispatcher');
const Student = require('../models/Student');
const Schedule = require('../models/StudentSchedule');
const Term = require('../models/Term');
const Action = require('../models/WorkflowAction');
const validator = require('../services/advisingScheduleValidation');
const workflow = require('../controllers/advisingWorkflowController');
const inbox = require('../controllers/notificationController');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Assignment = require('../models/AdvisorAssignment');
const advisorController = require('../controllers/advisorController');
const SlotRequest = require('../models/SlotChangeRequest');
const Offering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const slotRequests = require('../controllers/advisingSlotRequestController');
const slotDecisions = require('../controllers/advisingSlotDecisionController');

const id = n => String(n).padStart(24, '0');
const query = value => ({
  select() { return this; }, session() { return this; }, sort() { return this; },
  lean: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('review, processing and reopening notify only after the transaction commits; rejected and rolled-back changes send nothing', async t => {
  const student = { _id: id(1), studentType: 'Advising', isActive: true };
  const term = { _id: id(2) };
  const schedule = { _id: id(3), status: 'Draft', requestRevision: 0, save: async () => {} };
  let committed = false, abort = false, valid = true;
  const events = [];
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async work => { committed = false; await work(); if (abort) throw new Error('transaction aborted'); committed = true; },
    endSession: async () => {},
  }));
  t.mock.method(Term, 'findById', () => query(term));
  t.mock.method(Student, 'findOne', () => query(student));
  t.mock.method(Student, 'findById', () => query(student));
  t.mock.method(Schedule, 'findOne', () => query(schedule));
  t.mock.method(Action, 'findOne', () => query(null));
  t.mock.method(Action, 'countDocuments', () => query(0));
  t.mock.method(Action, 'create', async rows => rows.map(row => ({ toObject: () => row })));
  t.mock.method(validator, 'validateAdvisingSchedule', async () => ({ valid, processable: valid }));
  t.mock.method(notifications, 'safeEmit', async (event, payload) => {
    assert.equal(committed, true);
    assert.equal(payload.studentId, student._id);
    events.push({ event, payload });
    return { delivered: 1 };
  });
  const req = { workflowStudent: student, query: {}, body: { termId: term._id },
    user: { role: 'coordinator', fullName: 'Coordinator', email: 'coordinator@guc.edu.eg' } };
  const run = async action => {
    const res = response();
    await workflow.transition({ ...req, params: { workflowAction: action } }, res, error => { res.error = error; });
    return res;
  };
  valid = false;
  assert.equal((await run('ready')).code, 409);
  assert.equal(events.length, 0);
  valid = true;
  assert.equal((await run('ready')).code, 200);
  assert.equal((await run('process')).code, 200);
  req.body.reason = 'Correct the tutorial.';
  assert.equal((await run('reopen')).code, 200);
  assert.deepEqual(events.map(row => row.event), ['ADVISING_REVIEW_READY', 'SCHEDULE_PROCESSED', 'SCHEDULE_REOPENED']);
  assert.equal(new Set(events.map(row => row.payload.dedupeKey)).size, 3);
  abort = true;
  assert.match((await run('ready')).error.message, /aborted/);
  assert.equal(events.length, 3);
});

test('notification reads and read markers are always scoped to the signed-in recipient', async t => {
  const user = { _id: id(1) };
  t.mock.method(Notification, 'find', filter => {
    assert.deepEqual(filter, { recipient: user._id, isRead: false });
    return query([]);
  });
  await inbox.getNotifications({ user, query: { unread: 'true', recipient: id(99) } }, response());
  t.mock.method(Notification, 'findOneAndUpdate', async filter => {
    assert.deepEqual(filter, { _id: id(2), recipient: user._id });
    return null;
  });
  const res = response();
  await inbox.markAsRead({ user, params: { id: id(2) } }, res);
  assert.equal(res.code, 404);
  t.mock.method(Notification, 'updateMany', async filter => {
    assert.deepEqual(filter, { recipient: user._id, isRead: false });
    return { modifiedCount: 1 };
  });
  await inbox.markAllAsRead({ user }, response());
});

test('assigning an advisor notifies the new advisor once; assigning the same person again sends nothing', async t => {
  const student = { _id: id(1), studentId: '66-2001', fullName: 'Student', advisor: null, save: async () => {} };
  const advisor = { _id: id(2), role: 'ta', fullName: 'Advisor', email: 'advisor@guc.edu.eg', inAdvisingSystem: true, isActive: true };
  let committed = false;
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async work => { committed = false; await work(); committed = true; }, endSession: async () => {},
  }));
  t.mock.method(Student, 'findOne', () => query(student));
  t.mock.method(User, 'findOne', () => query(advisor));
  t.mock.method(Assignment, 'findOne', () => query(student.advisor ? { advisor: advisor._id } : null));
  t.mock.method(Assignment, 'create', async () => []);
  t.mock.method(notifications, 'safeEmit', async (event, payload) => {
    assert.equal(committed, true);
    assert.equal(event, 'ADVISOR_ASSIGNED');
    assert.deepEqual(payload, { studentId: student._id, advisorId: advisor._id });
  });
  const req = { body: { studentId: student.studentId, advisorEmail: advisor.email } };
  for (let i = 0; i < 2; i++) {
    const res = response();
    await advisorController.assignAdvisor(req, res, error => { throw error; });
    assert.equal(res.code, 200);
  }
  assert.equal(notifications.safeEmit.mock.callCount(), 1);
});

test('slot submission, withdrawal and rejection send the matching notification after committing', async t => {
  const student = { _id: id(1), fullName: 'Student', role: 'student', studentType: 'Advising' };
  const original = { _id: id(5), type: 'tutorial', day: 'Saturday', startTime: '08:00', endTime: '10:00' };
  const alternative = { ...original, _id: id(6), startTime: '10:00', endTime: '12:00', capacity: 30, assignedCount: 0 };
  const schedule = { _id: id(3), student: student._id, term: id(2), status: 'Ready for Student Review',
    courses: [{ courseOffering: id(4), tutorialSlots: [original._id] }], save: async () => {} };
  let request, committed = false;
  const events = [];
  t.mock.method(mongoose, 'startSession', async () => ({
    withTransaction: async work => { committed = false; await work(); committed = true; }, endSession: async () => {},
  }));
  t.mock.method(Schedule, 'findOne', () => query(schedule));
  t.mock.method(Student, 'findOne', () => query(student));
  t.mock.method(Offering, 'findOne', () => ({ ...query({ slots: [original, alternative] }), populate() { return this; } }));
  t.mock.method(Slot, 'find', () => query([]));
  t.mock.method(SlotRequest, 'create', async rows => {
    request = { ...rows[0], _id: id(7), save: async () => {} };
    return [request];
  });
  t.mock.method(SlotRequest, 'findOne', () => query(request));
  t.mock.method(SlotRequest, 'countDocuments', () => query(0));
  t.mock.method(Action, 'create', async () => []);
  t.mock.method(notifications, 'safeEmit', async (event, payload) => {
    assert.equal(committed, true);
    assert.equal(payload.studentId, student._id);
    events.push(event);
  });
  const req = { user: student, workflowStudent: student, query: {}, params: { requestId: id(7) },
    body: { termId: schedule.term, originalSlotId: original._id, replacementSlotId: alternative._id } };
  const next = error => { throw error; };
  const res = response();
  await slotRequests.submitRequest(req, res, next);
  assert.equal(res.code, 201);
  await slotRequests.withdrawRequest(req, response(), next);
  assert.equal(request.status, 'Withdrawn');
  request.status = 'Pending';
  await slotDecisions.decideRequest({ ...req, body: { termId: schedule.term, decision: 'reject', responseNote: 'Keep the original tutorial.' } }, response(), next);
  assert.equal(request.status, 'Rejected');
  assert.deepEqual(events, ['SLOT_CHANGE_SUBMITTED', 'SLOT_CHANGE_WITHDRAWN', 'SLOT_CHANGE_DECIDED']);
});
