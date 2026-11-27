const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requestableCourses } = require('../services/extraHoursCourseSelection');
const mandatorySelection = require('../services/mandatorySelectionService');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const mongoose = require('mongoose');
const service = require('../services/extraHoursService');

function fixture() {
  const student = { studentType: 'Advising', currentSemester: 7, major: 'CS' };
  const term = { _id: 'term', season: 'Winter' };
  const offerings = ['failed', 'unattended', 'completed', 'optional', 'removed', 'spring', 'unpublished'].map(id => ({
    _id: `offering-${id}`, term: 'term', isPublished: id !== 'unpublished',
    eligibleGroups: [{ major: 'CS', semester: 7 }],
    course: { _id: id, courseCode: id, name: id, creditHours: 4, courseType: 'core', recommendedSemester: 7,
      offeringSeason: [id === 'spring' ? 'Spring' : 'Winter'], prerequisites: [] },
  }));
  const mandatory = ['failed', 'unattended', 'completed', 'removed', 'spring', 'unpublished'].map(id => ({
    id, removalApproved: id === 'removed', unavailableReason: ['spring', 'unpublished'].includes(id) ? 'Unavailable' : null,
  }));
  return { student, term, selection: { mandatory, offerings, completed: new Set(['completed']) } };
}

test('extra-hours choices include mandatory and additional courses, excluding completed and unavailable courses', () => {
  const f = fixture();
  assert.deepEqual(requestableCourses(f.student, f.term, f.selection, null).map(c => c._id), ['failed', 'optional', 'removed', 'unattended']);
});

test('additional courses can be requested both before and after addition to the draft', () => {
  const f = fixture();
  const schedule = { courses: [{ courseOffering: 'offering-optional' }] };
  assert.ok(requestableCourses(f.student, f.term, f.selection, schedule).some(c => c._id === 'optional'));
  assert.ok(requestableCourses(f.student, f.term, f.selection, null).some(c => c._id === 'optional'));
});

test('additional course choices enforce prerequisites, major, semester progression and term', () => {
  for (const invalidate of [
    offering => { offering.course.prerequisites = ['missing']; },
    offering => { offering.eligibleGroups = [{ major: 'DMET', semester: 7 }]; },
    offering => { offering.course.recommendedSemester = 8; offering.eligibleGroups = [{ major: 'CS', semester: 8 }]; },
    offering => { offering.term = 'other-term'; },
  ]) {
    const f = fixture();
    invalidate(f.selection.offerings.find(o => o.course._id === 'optional'));
    assert.ok(!requestableCourses(f.student, f.term, f.selection, null).some(c => c._id === 'optional'));
  }
});

test('bachelor requests allow eligible core and permitted humanities before they are added', () => {
  const f = fixture();
  const course = f.selection.offerings.find(o => o.course._id === 'optional').course;
  const schedule = { bachelorProject: { season: 'Winter' }, courses: [] };
  course.courseType = 'huma';
  course.name = 'German III';
  assert.ok(requestableCourses(f.student, f.term, f.selection, schedule).some(c => c._id === 'optional'));
  course.name = 'Academic Writing';
  assert.ok(!requestableCourses(f.student, f.term, f.selection, schedule).some(c => c._id === 'optional'));
});

test('saved bachelor accompanying courses remain requestable and completed courses remain excluded', () => {
  const f = fixture();
  const schedule = { bachelorProject: { season: 'Winter' }, courses: [
    { courseOffering: 'offering-optional' }, { courseOffering: 'offering-completed' },
  ] };
  assert.deepEqual(requestableCourses(f.student, f.term, f.selection, schedule).map(c => c._id), ['failed', 'optional', 'removed', 'unattended']);
  f.selection.offerings.find(o => o.course._id === 'optional').course.prerequisites = ['missing'];
  assert.ok(!requestableCourses(f.student, f.term, f.selection, schedule).some(c => c._id === 'optional'));
});

test('extra-hours list checks the assigned advisor and preview/submission reject courses outside the list', async t => {
  const advisorId = '670000000000000000000001';
  const studentId = '670000000000000000000002';
  const courseId = '670000000000000000000003';
  const student = { _id: studentId, studentType: 'Advising', advisor: advisorId };
  let selectionReads = 0;
  t.mock.method(Student, 'findById', () => ({ select: () => ({ lean: async () => student }) }));
  t.mock.method(mongoose.connection, 'collection', name => {
    assert.equal(name, 'terms');
    return { findOne: async () => ({ _id: 'term', season: 'Winter' }) };
  });
  t.mock.method(mandatorySelection, 'loadMandatorySelection', async () => {
    selectionReads++;
    return { mandatory: [], offerings: [], completed: new Set(), allowance: { allowedHours: 28 }, approvals: [] };
  });
  let schedule = null;
  t.mock.method(StudentSchedule, 'findOne', () => ({ lean: async () => schedule }));
  t.mock.method(ExtraHoursRequest, 'exists', async () => null);
  await assert.rejects(service.listCourses(advisorId), /Choose an advising student/);
  await assert.rejects(service.listCourses('other-advisor', studentId), error => error.statusCode === 403);
  assert.equal(selectionReads, 0);
  await assert.rejects(service.listCourses(advisorId, studentId), /No saved schedule/);
  schedule = { courses: [] };
  assert.deepEqual((await service.listCourses(advisorId, studentId)).courses, []);
  const input = { student: studentId, courses: [courseId], requestedHours: 4, graduatingWithinYear: true };
  await assert.rejects(service.previewRequest(advisorId, input), /Choose courses from the selected draft/);
  await assert.rejects(service.createRequest(advisorId, input), /Choose courses from the selected draft/);
});
