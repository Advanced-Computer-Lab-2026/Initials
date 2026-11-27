const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const eligibility = require('../services/exitExamEligibility');
const planning = require('../services/graduationPlanRules');
const Plan = require('../models/GraduationPlan');
const Offering = require('../models/CourseOffering');
const Request = require('../models/ExitExamRequest');
const Student = require('../models/Student');
const controller = require('../controllers/exitExamController');
const id = n => n.toString(16).padStart(24, '0');
const advisor = { _id: id(1), role: 'ta', inAdvisingSystem: true };
const student = { _id: id(2), advisor: advisor._id, gpa: 2, studentType: 'Advising' };
const course = { _id: id(20), courseCode: 'FAILED', creditHours: 4, prerequisites: [], offeringSeason: ['Winter'] };
const term = { _id: id(10), termStart: '2027-09-01', season: 'Winter', academicYear: '2027-2028' };
const makeContext = () => ({ student, nextTerms: [term], courses: new Map([[course._id, { ...course }]]), completed: new Set(), current: new Set(), failedRemaining: new Set([course._id]), creditLimit: 24, creditApprovals: [] });
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('108: regular placement requires the next published term, correct season, prerequisites and available approved hours', () => {
  const ctx = makeContext();
  const published = [{ term: term._id, isPublished: true }];
  assert.equal(eligibility.placementOptions(ctx, course, published).length, 1);
  assert.equal(eligibility.placementOptions(ctx, course, [{ term: id(99), isPublished: true }]).length, 0);
  assert.equal(eligibility.placementOptions(ctx, course, [{ term: term._id, isPublished: false }]).length, 0);
  assert.equal(eligibility.placementOptions(ctx, { ...course, offeringSeason: ['Spring'] }, published).length, 0);
  assert.equal(eligibility.placementOptions(ctx, { ...course, prerequisites: [id(21)] }, published).length, 0);
  ctx.completed.add(id(21));
  assert.equal(eligibility.placementOptions(ctx, { ...course, prerequisites: [id(21)] }, published).length, 1);
  ctx.courses.set(id(22), { _id: id(22), creditHours: 24 });
  const plan = [{ term: term._id, courses: [id(22)] }];
  assert.equal(eligibility.placementOptions(ctx, course, published, plan).length, 0);
  ctx.creditApprovals.push({ term: term._id, courses: [course._id], hours: 4 });
  assert.equal(eligibility.placementOptions(ctx, course, published, plan).length, 1);
});

test('108: a prerequisite planned earlier permits a regular repeat, while the same term does not', () => {
  const ctx = makeContext(); const earlier = { _id: id(11), termStart: '2027-02-01', season: 'Spring' };
  ctx.nextTerms.unshift(earlier); ctx.courses.set(id(21), { _id: id(21), creditHours: 4 });
  const withPrereq = { ...course, prerequisites: [id(21)] };
  assert.equal(eligibility.placementOptions(ctx, withPrereq, [{ term: term._id, isPublished: true }], [{ term: earlier._id, courses: [id(21)] }]).length, 1);
  assert.equal(eligibility.placementOptions(ctx, withPrereq, [{ term: term._id, isPublished: true }], [{ term: term._id, courses: [id(21)] }]).length, 0);
});

test('108: eligibility rejects multiple failures and pending requests, and permits a single failure without valid placement', async t => {
  const ctx = makeContext(); let offerings = []; let existing = null;
  t.mock.method(planning, 'loadPlanningContext', async () => ctx);
  t.mock.method(Offering, 'find', filter => { assert.deepEqual(filter.term.$in, [term._id]); assert.equal(filter.isPublished, true); return { lean: async () => offerings }; });
  t.mock.method(Plan, 'findOne', () => ({ sort: () => ({ lean: async () => null }) }));
  t.mock.method(Request, 'findOne', () => ({ lean: async () => existing }));
  assert.equal((await eligibility.getExitExamEligibility(student, advisor._id)).eligible, true);
  offerings = [{ term: term._id, isPublished: true }];
  assert.equal((await eligibility.getExitExamEligibility(student, advisor._id)).eligible, false);
  offerings = []; existing = { _id: id(30), status: 'Pending' };
  assert.match((await eligibility.getExitExamEligibility(student, advisor._id)).reason, /already waiting/);
  ctx.failedRemaining.add(id(99));
  assert.match((await eligibility.getExitExamEligibility(student, advisor._id)).reason, /exactly one/);
});

test('108: request checks assigned advisor, nonempty reason and exact eligible failed course', async t => {
  t.mock.method(Student, 'findById', async () => student);
  t.mock.method(eligibility, 'getExitExamEligibility', async () => ({ eligible: true, course: { id: course._id } }));
  let saved;
  t.mock.method(Request, 'create', async data => { saved = data; return data; });
  const req = { params: { studentId: student._id }, user: advisor, body: { courseId: course._id, reason: 'No offering in the next planning terms.' } };
  let res = response(); await controller.requestExitExam({ ...req, user: { ...advisor, _id: id(9) } }, res); assert.equal(res.code, 403);
  res = response(); await controller.requestExitExam({ ...req, body: { ...req.body, reason: '' } }, res); assert.equal(res.code, 400);
  res = response(); await controller.requestExitExam({ ...req, body: { ...req.body, courseId: id(99) } }, res); assert.equal(res.code, 400);
  assert.equal(notifications.safeEmit.mock.callCount(), 0);
  res = response(); await controller.requestExitExam(req, res); assert.equal(res.code, 201); assert.equal(saved.advisor, advisor._id);
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[0], 'EXIT_EXAM_REQUESTED');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, student._id);
});

test('109: both decisions require a note; approval rechecks eligibility; review is conditional on Pending', async t => {
  const pending = { _id: id(30), student: student._id, advisor: advisor._id, course: course._id, status: 'Pending' };
  t.mock.method(Request, 'findById', async () => pending);
  t.mock.method(Student, 'findById', async () => student);
  let eligible = true; let writes = 0;
  t.mock.method(eligibility, 'getExitExamEligibility', async () => ({ eligible, course: { id: course._id }, reason: 'A regular offering is now available.' }));
  t.mock.method(Request, 'findOneAndUpdate', async (filter, update) => { writes++; assert.equal(filter.status, 'Pending'); return { ...pending, ...update.$set }; });
  const req = { params: { requestId: pending._id }, user: { _id: id(3), role: 'coordinator' }, body: { status: 'Approved', coordinatorResponse: 'Approved after reviewing the next terms.' } };
  for (const status of ['Approved', 'Rejected']) { const res = response(); await controller.reviewExitExam({ ...req, body: { status } }, res); assert.equal(res.code, 400); }
  let res = response(); await controller.reviewExitExam(req, res); assert.equal(res.body.request.status, 'Approved'); assert.equal(writes, 1);
  eligible = false;
  res = response(); await controller.reviewExitExam(req, res); assert.equal(res.code, 409); assert.equal(writes, 1);
  res = response(); await controller.reviewExitExam({ ...req, body: { status: 'Rejected', coordinatorResponse: 'Place the course in the next valid term.' } }, res);
  assert.equal(res.body.request.status, 'Rejected'); assert.equal(writes, 2);
  assert.deepEqual(notifications.safeEmit.mock.calls.map(call => call.arguments[0]), ['EXIT_EXAM_DECIDED', 'EXIT_EXAM_DECIDED']);
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, student._id);
  assert.match(notifications.safeEmit.mock.calls[0].arguments[1].details, /Approved/);
});
