const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../services/graduationPlanRules');
const Plan = require('../models/GraduationPlan');
const approvals = require('../services/advisingApprovals');
const { loadPlanExtraHours } = require('../services/graduationPlanExtraHours');

function fixture() {
  const term = { _id: '670000000000000000000011', season: 'Spring', academicYear: '2027-2028', termStart: new Date('2028-02-01') };
  const courses = [
    { _id: '670000000000000000000021', courseCode: 'CSEN 1', creditHours: 24, offeringSeason: ['Spring'] },
    { _id: '670000000000000000000022', courseCode: 'CSEN 2', creditHours: 4, offeringSeason: ['Spring'] },
  ];
  const ctx = { student: { _id: '670000000000000000000001', gpa: 2, currentSemester: 8 }, creditLimit: 24, courses: new Map(courses.map(c => [c._id, c])), nextTerms: [term], remainingIds: new Set(courses.map(c => c._id)), requirements: courses.map(c => ({ label: c.courseCode, remainingCount: 1, courseIds: [c._id] })), completed: new Set(), current: new Set(), failedRemaining: new Set(), creditApprovals: [] };
  return { ctx, term, courses, input: [{ termId: term._id, courseIds: courses.map(c => c._id) }] };
}

test('graduation drafts allow proposed extra hours; submission uses the plan notification decision without payment', () => {
  const { ctx, term, courses, input } = fixture();
  assert.deepEqual(rules.checkPlan(ctx, input, { allowExtraHours: true }).errors, []);
  assert.match(rules.checkPlan(ctx, input).errors.join(' '), /approval for 4 extra hours/);
  ctx.creditApprovals = [{ term: term._id, courses: [courses[1]._id], hours: 4, activatedAt: new Date() }];
  assert.equal(rules.checkPlan(ctx, input).errors.length, 1, 'paid schedule hours cannot authorize a graduation plan');
  const review = { term: term._id, courses: courses.map(c => c._id), standardHours: 24, totalHours: 28, hours: 4, status: 'Approved' };
  assert.deepEqual(rules.checkPlan(ctx, input, { hoursReviews: [review] }).errors, []);
  for (const status of ['Pending', 'Rejected']) assert.equal(rules.checkPlan(ctx, input, { hoursReviews: [{ ...review, status }] }).errors.length, 1);
  assert.equal(rules.checkPlan(ctx, input, { hoursReviews: [{ ...review, term: 'another-term' }] }).errors.length, 1);
  assert.equal(rules.checkPlan(ctx, input, { hoursReviews: [{ ...review, courses: [courses[1]._id] }] }).errors.length, 1);
  ctx.student.gpa = 3.7;
  assert.match(rules.checkPlan(ctx, input, { allowExtraHours: true, hoursReviews: [review] }).errors.join(' '), /maximum is 24/);
  ctx.student.gpa = 2;
  courses[0].creditHours = 32;
  assert.match(rules.checkPlan(ctx, input, { allowExtraHours: true }).errors.join(' '), /maximum is 34/);
});

test('plan request uses saved term total once and rejects unowned or missing plan terms', async t => {
  const { ctx, term, courses } = fixture();
  let plan = { terms: [{ term: term._id, courses: courses.map(c => c._id) }] };
  t.mock.method(Plan, 'findOne', filter => {
    assert.equal(filter.advisor, 'advisor');
    assert.equal(filter.student, ctx.student._id);
    return { lean: async () => plan };
  });
  t.mock.method(rules, 'loadPlanningContext', async () => ctx);
  t.mock.method(approvals, 'getExtraHoursApprovals', async () => []);
  const summary = (await loadPlanExtraHours(ctx.student, 'advisor', 'plan', term)).summary;
  assert.equal(summary.selectedHours, 28);
  assert.equal(summary.projectedHours, 28);
  assert.equal(summary.requestedHours, 4);
  await assert.rejects(loadPlanExtraHours(ctx.student, 'advisor', 'plan', { _id: 'missing' }), /no courses/);
  plan = null;
  await assert.rejects(loadPlanExtraHours(ctx.student, 'advisor', 'plan', term), /one of your saved/);
});

test('graduation-plan preview prices only the excess and preserves graduation eligibility limits', async t => {
  const service = require('../services/extraHoursService');
  const Student = require('../models/Student');
  const Request = require('../models/ExtraHoursRequest');
  const mongoose = require('mongoose');
  const { ctx, term, courses } = fixture();
  const advisor = '670000000000000000000002';
  const student = { ...ctx.student, advisor, studentType: 'Advising' };
  const planId = '670000000000000000000003';
  t.mock.method(Student, 'findById', () => ({ select: () => ({ lean: async () => student }) }));
  t.mock.method(Request, 'exists', async () => null);
  t.mock.method(Plan, 'findOne', () => ({ lean: async () => ({ terms: [{ term: term._id, courses: courses.map(course => course._id) }] }) }));
  t.mock.method(rules, 'loadPlanningContext', async () => ctx);
  t.mock.method(approvals, 'getExtraHoursApprovals', async () => []);
  t.mock.method(mongoose.connection, 'collection', name => name === 'terms'
    ? { findOne: async filter => { assert.equal(String(filter._id), term._id); return term; } }
    : { find: () => ({ project: () => ({ toArray: async () => [] }) }) });
  const body = { student: student._id, term: term._id, graduationPlan: planId, courses: [courses[1]._id], requestedHours: 4, graduatingWithinYear: true };
  const preview = await service.previewRequest(advisor, body);
  assert.equal(preview.eligible, true);
  assert.equal(preview.totalHours, 4);
  assert.equal(preview.eligibility.selectedHours, 28);
  assert.equal(preview.eligibility.projectedHours, 28);
  const notGraduating = await service.previewRequest(advisor, { ...body, graduatingWithinYear: false });
  assert.equal(notGraduating.eligible, false);
  await assert.rejects(service.previewRequest(advisor, { ...body, courses: ['670000000000000000000099'] }), /selected draft/);
});
