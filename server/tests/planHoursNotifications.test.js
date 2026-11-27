const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Plan = require('../models/GraduationPlan');
const Student = require('../models/Student');
const User = require('../models/User');
const Notification = require('../models/Notification');
const planning = require('../services/graduationPlanRules');
const service = require('../services/planHoursNotifications');
const plans = require('../controllers/graduationPlanController');

const id = n => String(n).padStart(24, '0');
const query = value => ({ select() { return this; }, session() { return this; }, lean: async () => value,
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });

function fixture(t) {
  const advisor = id(1), coordinator = id(5);
  const student = { _id: id(2), fullName: 'Student', isActive: true, studentType: 'Advising', gpa: 2, currentSemester: 8 };
  const term = { _id: id(3), season: 'Spring', academicYear: '2027-2028', termStart: '2028-02-01' };
  const courses = [24, 2].map((creditHours, i) => ({ _id: id(i + 7), courseCode: `CSEN ${i + 1}`, creditHours, offeringSeason: ['Spring'], prerequisites: [] }));
  let plan = { _id: id(4), student: student._id, advisor, status: 'Draft', updatedAt: new Date(),
    terms: [{ term: term._id, courses: courses.map(c => c._id) }], hoursReviews: [] };
  let notices = [];
  let coordinators = [{ _id: coordinator }, { _id: id(6) }];
  let loseRace = false, failNotice = false, noticeWrites = 0;
  const ctx = { student, creditLimit: 24, courses: new Map(courses.map(c => [c._id, c])), nextTerms: [term],
    requirements: courses.map(c => ({ label: c.courseCode, remainingCount: 1, courseIds: [c._id] })),
    remainingIds: new Set(courses.map(c => c._id)), completed: new Set(), current: new Set(), failedRemaining: new Set() };
  t.mock.method(mongoose.connection, 'transaction', async work => {
    const beforePlan = structuredClone(plan), beforeNotices = structuredClone(notices);
    try { return await work({}); }
    catch (error) { plan = beforePlan; notices = beforeNotices; throw error; }
  });
  t.mock.method(Student, 'findById', async () => student);
  t.mock.method(planning, 'loadPlanningContext', async () => ctx);
  t.mock.method(Plan, 'findOne', filter => query(String(filter.advisor) === advisor && plan.status === 'Draft' ? plan : null));
  t.mock.method(Plan, 'findById', () => query(plan));
  t.mock.method(Plan, 'find', () => query([plan]));
  t.mock.method(Plan, 'findOneAndUpdate', async (filter, update) => {
    if (loseRace) return null;
    if (update.$push) plan.hoursReviews.push({ ...update.$push.hoursReviews, courses: [...update.$push.hoursReviews.courses] });
    else if (update.$set.status) Object.assign(plan, update.$set);
    else {
      const review = plan.hoursReviews.find(row => String(row._id) === String(filter.hoursReviews.$elemMatch._id));
      if (review.status !== 'Pending') return null;
      review.status = update.$set['hoursReviews.$.status'];
      review.decidedBy = update.$set['hoursReviews.$.decidedBy'];
    }
    return plan;
  });
  t.mock.method(User, 'find', filter => {
    assert.deepEqual(filter, { role: 'coordinator', isActive: true });
    return query(coordinators);
  });
  t.mock.method(Notification, 'findOne', filter => query(notices.find(row => String(row._id) === filter._id && row.recipient === filter.recipient && row.type === filter.type)));
  t.mock.method(Notification, 'updateOne', async (filter, update, options) => {
    assert.ok(options.session, 'notification and plan must commit together');
    if (failNotice) throw new Error('Notification write failed');
    if (notices.some(row => row.recipient === filter.recipient && row.dedupeKey === filter.dedupeKey)) return { upsertedCount: 0 };
    notices.push({ _id: id(50 + noticeWrites++), ...filter, ...update.$setOnInsert });
    return { upsertedCount: 1 };
  });
  t.mock.method(Notification, 'updateMany', async filter => {
    notices.filter(row => String(row.planHours?.review) === String(filter['planHours.review'])).forEach(row => { row.isRead = true; });
  });
  // A plan approval must never enter the student payment/request workflow.
  for (const model of ['ExtraHoursRequest', 'ExtraHoursApproval', 'ExtraHoursCharge', 'PaymentAttempt', 'Registration']) {
    t.mock.method(require('../models/' + model), 'create', async () => { throw new Error(`Unexpected ${model} creation`); });
  }
  return { advisor, coordinator, student, term, courses, ctx, get plan() { return plan; }, get notices() { return notices; },
    set loseRace(value) { loseRace = value; }, set failNotice(value) { failNotice = value; }, set coordinators(value) { coordinators = value; } };
}

test('button sends actionable notifications only to coordinators, once, without any payment record', async t => {
  const f = fixture(t);
  for (let i = 0; i < 2; i++) await service.notifyCoordinator(f.plan._id, f.advisor, f.term._id);
  assert.equal(f.plan.hoursReviews.length, 1);
  assert.equal(f.notices.length, 2);
  assert.deepEqual(f.notices.map(row => row.recipient), [f.coordinator, id(6)]);
  assert.match(f.notices[0].message, /2 extra hours \(26 selected, 24 allowed\)/);
  assert.ok(f.notices.every(row => row.planHours.review && !row.link));
  await assert.rejects(service.notifyCoordinator(f.plan._id, id(99), f.term._id), /draft was not found/);
});

for (const decision of ['Approved', 'Rejected']) test(`${decision} notifies the original advisor and controls submission without payment`, async t => {
  const f = fixture(t);
  await service.notifyCoordinator(f.plan._id, f.advisor, f.term._id);
  const noticeId = f.notices[0]._id;
  await assert.rejects(service.decide(noticeId, id(99), decision), /your inbox/);
  await service.decide(noticeId, f.coordinator, decision);
  assert.equal(f.plan.hoursReviews[0].status, decision);
  const advisorNotice = f.notices.find(row => row.recipient === f.advisor);
  assert.match(advisorNotice.message, new RegExp(decision));
  assert.equal(advisorNotice.link, `/advisor/graduation-plans/${f.plan._id}`);
  assert.equal(f.notices.filter(row => row.planHours).every(row => row.isRead), true);
  const secondCoordinator = f.notices.find(row => row.recipient === id(6));
  await assert.rejects(service.decide(secondCoordinator._id, id(6), 'Approved'), /already decided/);
  assert.equal(f.notices.filter(row => row.recipient === f.advisor).length, 1);
  const check = planning.checkPlan(f.ctx, [{ termId: f.term._id, courseIds: f.courses.map(c => c._id) }], { hoursReviews: f.plan.hoursReviews });
  assert.equal(check.errors.length === 0, decision === 'Approved');
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  t.mock.method(require('../services/notificationDispatcher'), 'safeEmit', async () => ({ delivered: 1 }));
  await plans.submitGraduationPlan({ params: { planId: f.plan._id }, user: { _id: f.advisor } }, res);
  assert.equal(res.code, decision === 'Approved' ? 200 : 409);
});

test('changed courses invalidate the approval action; a losing concurrent decision sends no advisor update', async t => {
  const f = fixture(t);
  await service.notifyCoordinator(f.plan._id, f.advisor, f.term._id);
  f.plan.terms[0].courses.reverse();
  f.loseRace = true;
  await assert.rejects(service.decide(f.notices[0]._id, f.coordinator, 'Approved'), /approval changed/);
  assert.equal(f.plan.hoursReviews[0].status, 'Pending');
  assert.equal(f.notices.length, 2);
  f.loseRace = false;
  f.courses[0].creditHours = 25;
  await assert.rejects(service.decide(f.notices[0]._id, f.coordinator, 'Approved'), /courses or allowance changed/);
  assert.equal(f.plan.hoursReviews[0].status, 'Pending');
});

test('notification write failure and missing coordinators roll back the plan review', async t => {
  const f = fixture(t);
  f.failNotice = true;
  await assert.rejects(service.notifyCoordinator(f.plan._id, f.advisor, f.term._id), /Notification write failed/);
  assert.equal(f.plan.hoursReviews.length, 0);
  f.failNotice = false; f.coordinators = [];
  await assert.rejects(service.notifyCoordinator(f.plan._id, f.advisor, f.term._id), /No active coordinator/);
  assert.equal(f.plan.hoursReviews.length, 0);
});

test('coordinator notification status reflects the shared decision and marks changed course selections outdated', async t => {
  const f = fixture(t);
  await service.notifyCoordinator(f.plan._id, f.advisor, f.term._id);
  assert.equal((await service.addReviewStatus(f.notices))[0].planHours.status, 'Pending');
  f.plan.terms[0].courses.pop();
  assert.equal((await service.addReviewStatus(f.notices))[0].planHours.status, 'Outdated');
});

test('HTTP routes allow only an advisor to notify and only a coordinator to decide', async t => {
  const jwt = require('jsonwebtoken');
  const app = require('../src/app');
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'plan-hours-notification-test';
  const accounts = ['ta', 'coordinator', 'student', 'administrator'].map((role, i) => ({ _id: id(i + 80), role, isActive: true, inAdvisingSystem: role === 'ta' }));
  t.mock.method(User, 'findById', value => ({ select: async () => accounts.find(account => account._id === value) }));
  t.mock.method(service, 'notifyCoordinator', async (_plan, advisorId) => {
    assert.equal(advisorId, accounts[0]._id);
    return { message: 'Coordinator notified' };
  });
  t.mock.method(service, 'decide', async (_notice, coordinatorId) => {
    assert.equal(coordinatorId, accounts[1]._id);
    return { status: 'Approved' };
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const call = (role, path, method, body) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: accounts[role]._id }, process.env.JWT_SECRET)}` }, body: JSON.stringify(body),
  });
  try {
    for (const role of [1, 2, 3]) assert.equal((await call(role, `/api/graduation-plans/${id(4)}/notify-extra-hours`, 'POST', { termId: id(3) })).status, 403);
    assert.equal((await call(0, `/api/graduation-plans/${id(4)}/notify-extra-hours`, 'POST', { termId: id(3) })).status, 201);
    for (const role of [0, 2, 3]) assert.equal((await call(role, `/api/notifications/${id(9)}/plan-hours`, 'PATCH', { decision: 'Approved' })).status, 403);
    assert.equal((await call(1, `/api/notifications/${id(9)}/plan-hours`, 'PATCH', { decision: 'Approved' })).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  }
});
