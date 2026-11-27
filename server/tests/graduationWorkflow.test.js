const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../services/graduationPlanRules');
const Plan = require('../models/GraduationPlan');
const Student = require('../models/Student');
const drafts = require('../controllers/graduationPlanDraftController');
const plans = require('../controllers/graduationPlanController');

const id = n => n.toString(16).padStart(24, '0');
const advisor = { _id: id(1), role: 'ta', inAdvisingSystem: true };
const student = { _id: id(2), studentType: 'Advising', advisor: advisor._id, gpa: 2 };
function response() { return { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; }
function query(value) { return { populate() { return this; }, sort() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } }; }
function fixture() {
  const terms = [{ _id: id(10), season: 'Winter', academicYear: '2027-2028', termStart: '2027-09-01' }, { _id: id(11), season: 'Spring', academicYear: '2027-2028', termStart: '2028-02-01' }];
  const courses = [{ _id: id(20), courseCode: 'FIRST', creditHours: 4, offeringSeason: ['Winter'] }, { _id: id(21), courseCode: 'NEXT', creditHours: 4, offeringSeason: ['Spring'], prerequisites: [id(20)] }];
  const ctx = { student, nextTerms: terms, courses: new Map(courses.map(course => [String(course._id), course])), remainingIds: new Set(courses.map(course => String(course._id))), requirements: courses.map(course => ({ label: course.courseCode, remainingCount: 1, courseIds: [String(course._id)] })), completed: new Set(), current: new Set(), failedRemaining: new Set(), creditLimit: 24, creditApprovals: [] };
  return { ctx, terms, courses, input: [{ termId: id(10), courseIds: [id(20)] }, { termId: id(11), courseIds: [id(21)] }] };
}

test('103/106: unfinished drafts remain incomplete; seasons, prerequisites, duplicate placement and next terms are checked', () => {
  const { ctx, input } = fixture();
  assert.equal(rules.checkPlan(ctx, input).complete, true);
  assert.equal(rules.checkPlan(ctx, input.slice(0, 1)).complete, false);
  assert.match(rules.checkPlan(ctx, [{ termId: id(10), courseIds: [id(21)] }]).errors.join(' '), /not offered.*needs FIRST/);
  assert.match(rules.checkPlan(ctx, [{ termId: id(99), courseIds: [id(20)] }]).errors.join(' '), /next Winter/);
  assert.match(rules.checkPlan(ctx, [...input, { termId: id(10), courseIds: [id(20)] }]).errors.join(' '), /more than once/);
  ctx.completed.add(id(20)); ctx.remainingIds.delete(id(20));
  assert.match(rules.checkPlan(ctx, input).errors.join(' '), /remaining courses/);
});

test('107/109: only an approved exit exam for the single missing failed course completes a plan', () => {
  const { ctx } = fixture();
  ctx.failedRemaining.add(id(20));
  ctx.current.add(id(21)); ctx.remainingIds.delete(id(21)); ctx.requirements.pop();
  assert.equal(rules.checkPlan(ctx, []).complete, false);
  ctx.exitExamCourseId = id(20);
  assert.equal(rules.checkPlan(ctx, []).coveredByExitExam, true);
  assert.equal(rules.checkPlan(ctx, []).complete, true);
  ctx.exitExamCourseId = null;
  assert.equal(rules.checkPlan(ctx, []).complete, false, 'pending or rejected exam does not cover the course');
  ctx.exitExamCourseId = id(20); ctx.failedRemaining.add(id(22));
  assert.equal(rules.checkPlan(ctx, []).complete, false);
});

test('103: choosing a different elective does not silently erase an unresolved failed course', () => {
  const { ctx, courses } = fixture();
  courses[1].prerequisites = []; courses[1].offeringSeason = ['Winter'];
  ctx.requirements = [{ label: 'Elective choice', remainingCount: 1, courseIds: [courses[0]._id, courses[1]._id] }];
  ctx.failedRemaining.add(courses[0]._id);
  assert.equal(rules.checkPlan(ctx, [{ termId: id(10), courseIds: [courses[1]._id] }]).complete, false);
  assert.equal(rules.checkPlan(ctx, [{ termId: id(10), courseIds: [courses[0]._id] }]).complete, true);
  ctx.exitExamCourseId = courses[0]._id;
  assert.equal(rules.checkPlan(ctx, []).complete, true);
});

test('106: private drafts and returned rejected drafts cannot be opened by coordinator, student or another advisor', async t => {
  for (const status of ['Draft', 'Rejected']) {
    t.mock.method(Plan, 'findById', () => query({ _id: id(30), status, advisor, student }));
    for (const user of [{ _id: id(3), role: 'coordinator' }, { _id: student._id, role: 'student' }, { _id: id(4), role: 'ta' }]) {
      const res = response(); await drafts.getGraduationPlan({ params: { planId: id(30) }, user }, res);
      assert.equal(res.code, 404);
    }
  }
});

test('106: list filters cannot reveal a private draft', async t => {
  let seen;
  t.mock.method(Plan, 'find', filter => { seen = filter; return query([]); });
  let res = response(); await plans.getSubmittedPlans({ query: { status: 'Draft' }, user: { role: 'coordinator' } }, res);
  assert.equal(res.code, 400);
  res = response(); await plans.getSubmittedPlans({ query: {}, user: { role: 'coordinator' } }, res);
  assert.deepEqual(seen.status, { $in: ['Submitted', 'Accepted'] });
});

test('104/105: submitted plans cannot be changed or deleted, even by their creator', async t => {
  t.mock.method(Plan, 'findById', async () => ({ _id: id(30), advisor: advisor._id, status: 'Submitted' }));
  for (const action of [drafts.updateGraduationPlan, drafts.deleteGraduationPlan]) {
    const res = response(); await action({ params: { planId: id(30) }, user: advisor, body: { terms: [] } }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /submitted plan cannot/);
  }
});

test('103/104/106: creator can save incomplete drafts and update their own draft', async t => {
  const { ctx, input } = fixture(); let saved;
  const plan = { _id: id(30), advisor: advisor._id, student: student._id, status: 'Draft', updatedAt: new Date() };
  t.mock.method(Student, 'findById', async () => student);
  t.mock.method(Plan, 'exists', async () => null);
  t.mock.method(rules, 'loadPlanningContext', async () => ctx);
  t.mock.method(Plan, 'create', async data => { saved = data; return plan; });
  t.mock.method(Plan, 'findById', () => query(plan));
  let res = response(); await drafts.createGraduationPlan({ body: { studentId: student._id, terms: input.slice(0, 1) }, user: advisor }, res);
  assert.equal(res.code, 201); assert.equal(res.body.complete, false); assert.equal(saved.status, 'Draft');
  t.mock.method(Plan, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.advisor, advisor._id); assert.deepEqual(filter.status.$in, ['Draft', 'Rejected']);
    saved = update.$set; return plan;
  });
  res = response(); await drafts.updateGraduationPlan({ params: { planId: plan._id }, body: { terms: input }, user: advisor }, res);
  assert.equal(res.code, 200); assert.equal(res.body.complete, true); assert.equal(saved.terms.length, 2);
});

test('105: draft deletion checks creator and status again at the final write', async t => {
  const plan = { _id: id(30), advisor: advisor._id, status: 'Draft', updatedAt: new Date() };
  t.mock.method(Plan, 'findById', async () => plan);
  t.mock.method(Plan, 'deleteOne', async filter => { assert.equal(filter.advisor, advisor._id); assert.deepEqual(filter.status.$in, ['Draft', 'Rejected']); return { deletedCount: 1 }; });
  let res = response(); await drafts.deleteGraduationPlan({ params: { planId: plan._id }, user: advisor }, res);
  assert.equal(res.code, 200);
  res = response(); await drafts.deleteGraduationPlan({ params: { planId: plan._id }, user: { ...advisor, _id: id(9) } }, res);
  assert.equal(res.code, 404);
});

test('107: incomplete submission is rejected and complete submission atomically locks the draft', async t => {
  const { ctx, input } = fixture();
  const plan = { _id: id(30), advisor: advisor._id, student: student._id, status: 'Draft', updatedAt: new Date(), terms: [{ term: id(10), courses: [id(20)] }] };
  t.mock.method(Plan, 'findById', async () => plan);
  t.mock.method(Student, 'findById', async () => student);
  t.mock.method(rules, 'loadPlanningContext', async () => ctx);
  let writes = 0;
  t.mock.method(Plan, 'findOneAndUpdate', async (filter, update) => { writes++; assert.equal(filter.status, 'Draft'); assert.equal(filter.advisor, advisor._id); return { ...plan, ...update.$set }; });
  let res = response(); await plans.submitGraduationPlan({ params: { planId: plan._id }, user: advisor }, res);
  assert.equal(res.code, 409); assert.equal(writes, 0);
  plan.terms = input.map(entry => ({ term: entry.termId, courses: entry.courseIds }));
  res = response(); await plans.submitGraduationPlan({ params: { planId: plan._id }, user: advisor }, res);
  assert.equal(res.code, 200); assert.equal(res.body.plan.status, 'Submitted'); assert.equal(writes, 1);
});

test('103/109: an unresolved failed elective remains required and an approved exit exam is represented on submission', async t => {
  const Curriculum = require('../models/Curriculum');
  const Result = require('../models/CourseResult');
  const Registration = require('../models/Registration');
  const Course = require('../models/Course');
  const Term = require('../models/Term');
  const ExitExam = require('../models/ExitExamRequest');
  const Approval = require('../models/ExtraHoursApproval');
  const failed = { _id: id(20), courseCode: 'FAILED', creditHours: 4, offeringSeason: ['Winter'] };
  const studentWithCurriculum = { ...student, curriculum: id(40) };
  const exam = { _id: id(50), course: failed._id };
  t.mock.method(Curriculum, 'findById', () => ({ lean: async () => ({ requirements: [{ key: 'pool', label: 'Elective', requiredCount: 1, courseIds: [failed._id, id(21)] }] }) }));
  t.mock.method(Result, 'find', () => ({ lean: async () => [{ course: failed._id, outcome: 'failed', countsTowardCompletion: false }, { course: id(21), outcome: 'passed', countsTowardCompletion: true }] }));
  t.mock.method(Registration, 'find', () => ({ lean: async () => [] }));
  t.mock.method(Course, 'find', () => ({ select: () => ({ lean: async () => [failed] }) }));
  t.mock.method(Term, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
  t.mock.method(ExitExam, 'find', () => ({ lean: async () => [exam] }));
  t.mock.method(Approval, 'find', () => ({ lean: async () => [] }));
  const ctx = await rules.loadPlanningContext(studentWithCurriculum);
  assert.equal(ctx.remainingIds.has(failed._id), true);
  assert.equal(ctx.exitExamRequestId, exam._id);
  assert.equal(rules.checkPlan(ctx, []).coveredByExitExam, true);
  const plan = { _id: id(30), student: student._id, advisor: advisor._id, status: 'Draft', terms: [], updatedAt: new Date() };
  t.mock.method(Plan, 'findById', async () => plan);
  t.mock.method(Student, 'findById', async () => studentWithCurriculum);
  t.mock.method(Plan, 'findOneAndUpdate', async (_filter, update) => ({ ...plan, ...update.$set }));
  const res = response(); await plans.submitGraduationPlan({ params: { planId: plan._id }, user: advisor }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.plan.exitExam, { request: exam._id, course: failed._id });
});
