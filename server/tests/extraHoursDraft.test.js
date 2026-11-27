const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { summarizeDraft } = require('../services/extraHoursDraftSummary');
const { checkEligibility, calculateCost } = require('../services/extraHoursRules');
const mandatorySelection = require('../services/mandatorySelectionService');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const service = require('../services/extraHoursService');

function fixture() {
  const student = { _id: '670000000000000000000001', studentType: 'Advising', advisor: '670000000000000000000002', currentSemester: 7, gpa: 2, major: 'CS' };
  const term = { _id: '670000000000000000000003', season: 'Winter', academicYear: '2026-2027' };
  const courses = [26, 4].map((creditHours, i) => ({
    _id: `67000000000000000000001${i}`, courseCode: `CSEN ${701 + i}`, name: `Course ${i}`,
    creditHours, courseType: 'core', recommendedSemester: 7, prerequisites: [], offeringSeason: ['Winter'],
  }));
  const offerings = courses.map((course, i) => ({ _id: `67000000000000000000002${i}`, term: term._id, course, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 7 }] }));
  const selection = { offerings, mandatory: [], completed: new Set(), allowance: { allowedHours: 28, increaseAllowed: true }, approvals: [] };
  const schedule = { status: 'Draft', courses: [{ courseOffering: offerings[0]._id, creditHours: 999 }] };
  return { student, term, courses, selection, schedule };
}

test('26 saved hours plus an unchecked four-credit course need two extra hours with a 28-hour allowance', () => {
  const f = fixture();
  assert.deepEqual(summarizeDraft(f.selection, f.schedule, [f.courses[1]]), { selectedHours: 26, projectedHours: 30, standardAllowance: 28, extraHoursNeeded: 2, currentExtraHours: 0, requestedHours: 2 });
  const eligibility = checkEligibility({ semester: 7, gpa: 2, graduatingWithinYear: false, selectedHours: 30 }, 2);
  assert.equal(eligibility.passed, true);
  const cost = calculateCost([{ course: 'extra', creditHours: 4, isRepeat: false }], 2);
  assert.equal(cost.totalHours, 2);
  assert.equal(cost.totalCost, 1600);
  assert.equal(cost.courses[0].creditHours, 4);
  assert.equal(cost.courses[0].requestedHours, 2);
});

test('the three-hour and 34-hour limits apply to draft totals and probation always blocks an increase', () => {
  const rules = { semester: 7, gpa: 2, graduatingWithinYear: false };
  assert.equal(checkEligibility({ ...rules, selectedHours: 31 }, 3).passed, true);
  assert.equal(checkEligibility({ ...rules, selectedHours: 32 }, 4).passed, false);
  assert.equal(checkEligibility({ ...rules, graduatingWithinYear: true, selectedHours: 34 }, 6).passed, true);
  assert.equal(checkEligibility({ ...rules, graduatingWithinYear: true, selectedHours: 35 }, 7).passed, false);
  assert.equal(checkEligibility({ ...rules, gpa: 3.7, selectedHours: 30 }, 2).passed, false);
});

test('settled hours are counted once and bachelor accompanying hours remain fully extra', () => {
  const f = fixture();
  f.selection.approvals = [{ courses: [f.courses[1]._id], hours: 1 }];
  assert.equal(summarizeDraft(f.selection, f.schedule, [f.courses[1]]).requestedHours, 1);
  f.schedule.bachelorProject = { season: 'Winter' };
  assert.equal(summarizeDraft(f.selection, f.schedule, [f.courses[1]]).extraHoursNeeded, 30);
  assert.throws(() => summarizeDraft(f.selection, null), /No saved schedule/);
  f.schedule.courses[0].courseOffering = 'deleted';
  assert.throws(() => summarizeDraft(f.selection, f.schedule), /missing or invalid/);
});

test('an unchecked course stays locked until its extra hours have active settlement coverage', () => {
  const f = fixture();
  const course = f.courses[1];
  assert.match(mandatorySelection.courseAdditionMessage(f.selection, f.schedule, course), /2 extra hours needed/);
  const request = { courses: [{ course: course._id }], settlementStatus: 'AwaitingPaymentChoice' };
  f.selection.unsettledExtraHours = [request];
  assert.match(mandatorySelection.courseAdditionMessage(f.selection, f.schedule, course), /choose payment or deferral/);
  request.settlementOption = 'PayNow';
  assert.match(mandatorySelection.courseAdditionMessage(f.selection, f.schedule, course), /complete payment/);
  request.settlementOption = 'Defer';
  assert.match(mandatorySelection.courseAdditionMessage(f.selection, f.schedule, course), /confirm deferral/);
  f.selection.unsettledExtraHours = [];
  f.selection.approvals = [{ courses: [course._id], hours: 2, activatedAt: new Date() }];
  assert.equal(mandatorySelection.courseAdditionMessage(f.selection, f.schedule, course), '');
  f.schedule.courses.push({ courseOffering: f.selection.offerings[1]._id, creditHours: 4 });
  assert.equal(summarizeDraft(f.selection, f.schedule).requestedHours, 0);
});

test('request preview reads the saved draft, rejects stale requested hours and refreshes the exact term', async t => {
  const f = fixture();
  let seenTerm;
  t.mock.method(Student, 'findById', () => ({ select: () => ({ lean: async () => f.student }) }));
  t.mock.method(StudentSchedule, 'findOne', () => ({ lean: async () => f.schedule }));
  t.mock.method(mandatorySelection, 'loadMandatorySelection', async (_student, term) => { seenTerm = String(term); return { ...f.selection, offerings: f.selection.offerings.map(offering => ({ ...offering, term: String(term) })) }; });
  t.mock.method(ExtraHoursRequest, 'exists', async () => null);
  t.mock.method(mongoose.connection, 'collection', name => {
    if (name === 'terms') return { findOne: async filter => {
      if (filter.isCurrent) return f.term;
      return String(filter._id) === f.term._id || String(filter._id) === '670000000000000000000088' ? { ...f.term, _id: String(filter._id) } : null;
    } };
    assert.equal(name, 'courseresults');
    return { find: () => ({ project: () => ({ toArray: async () => [] }) }) };
  });
  const input = { student: f.student._id, term: f.term._id, courses: [f.courses[1]._id], graduatingWithinYear: false, requestedHours: 2 };
  const list = await service.listCourses(f.student.advisor, f.student._id);
  assert.deepEqual(list.courses.map(course => course.id), [f.courses[1]._id]);
  let preview = await service.previewRequest(f.student.advisor, input);
  assert.equal(preview.eligible, true);
  assert.equal(preview.totalHours, 2);
  assert.equal(preview.totalCost, 1600);
  assert.equal(preview.courses[0].requestedHours, 2);
  assert.equal(preview.eligibility.selectedHours, 26);
  assert.equal(preview.eligibility.projectedHours, 30);
  assert.equal(preview.eligibility.extraHoursNeeded, 2);
  assert.equal(seenTerm, f.term._id);
  const otherTerm = '670000000000000000000088';
  await assert.rejects(service.listCourses(f.student.advisor, f.student._id, otherTerm), /current academic term/);
  await assert.rejects(service.previewRequest(f.student.advisor, { ...input, term: otherTerm }), /current academic term/);
  await assert.rejects(service.createRequest(f.student.advisor, { ...input, term: otherTerm }), /current academic term/);
  let saved;
  t.mock.method(ExtraHoursRequest, 'create', async body => { saved = { ...body, _id: '670000000000000000000099' }; return saved; });
  t.mock.method(ExtraHoursRequest, 'findById', () => {
    let populated = false;
    return { populate() { populated = true; return this; }, lean: async () => populated ? {
      ...saved, student: f.student, advisor: { _id: f.student.advisor }, term: f.term,
      courses: saved.courses.map(row => ({ ...row, course: f.courses.find(course => course._id === row.course) })),
    } : saved };
  });
  const created = await service.createRequest(f.student.advisor, input);
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[0], 'EXTRA_HOURS_REQUESTED');
  assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, f.student._id);
  assert.equal(saved.totalHours, 2);
  assert.equal(saved.courses[0].creditHours, 4);
  assert.equal(saved.courses[0].requestedHours, 2);
  assert.equal(saved.eligibility.selectedHours, 26);
  assert.equal(saved.eligibility.projectedHours, 30);
  assert.equal(f.schedule.courses.length, 1);
  await assert.rejects(service.previewRequest(f.student.advisor, { ...input, courses: [f.courses[0]._id] }), /selected draft/);
  assert.equal(created.request.courses[0].requestedHours, 2);
  await assert.rejects(service.previewRequest(f.student.advisor, { ...input, requestedHours: 4 }), /needs 2 extra hours/);
  f.courses[0].creditHours = 28;
  await assert.rejects(service.decideRequest(saved._id, { decision: 'Approved', note: 'Reviewed the proposed extra hours.' }, 'coordinator'), /no longer eligible/);
  preview = await service.previewRequest(f.student.advisor, { ...input, requestedHours: 4 });
  assert.equal(preview.eligible, false);
  assert.match(preview.reasons.join(' '), /maximum 31/);
  preview = await service.previewRequest(f.student.advisor, { ...input, requestedHours: 4, graduatingWithinYear: true });
  assert.equal(preview.eligible, true);
  f.courses[0].creditHours = 24;
  await assert.rejects(service.previewRequest(f.student.advisor, input), /does not need/);
});
