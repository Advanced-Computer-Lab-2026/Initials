const { test } = require('node:test')
const assert = require('node:assert/strict')
const { collectScheduleIssues } = require('../services/advisingScheduleValidation')

function fixture() {
  const student = { studentType: 'Advising', major: 'CS', currentSemester: 5 }
  const term = { _id: 'term', season: 'Winter' }
  const course = { _id: 'course', courseCode: 'CSEN 501', name: 'Databases', courseType: 'core', recommendedSemester: 5, offeringSeason: ['Winter'], prerequisites: ['passed'], creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 2 }
  const slots = ['lecture', 'tutorial', 'lab'].map((type, i) => ({ _id: type, type, day: ['Monday', 'Tuesday', 'Wednesday'][i], startTime: '09:00', endTime: '11:00', capacity: 1, assignedCount: 1 }))
  const offering = { _id: 'offering', term: 'term', course, isPublished: true, slots: slots.map(slot => slot._id), eligibleGroups: [{ major: 'CS', semester: 5 }] }
  const selection = { offerings: [offering], completed: new Set(['passed']), mandatory: [{ id: 'course', code: 'CSEN 501', offeringId: 'offering' }], allowance: { allowedHours: 30, increaseAllowed: true }, approvals: [] }
  const schedule = { courses: [{ courseOffering: 'offering', creditHours: 4, lectureSlots: ['lecture'], tutorialSlots: ['tutorial'], labSlots: ['lab'] }], totalCreditHours: 4, extraHours: { total: 0, approvalStatus: 'Not Required', paymentStatus: 'Not Required' } }
  return { student, term, slots, selection, schedule }
}

test('Req 79 accepts completed slot assignments even when this student occupies the final seat', () => {
  const result = collectScheduleIssues(fixture())
  assert.equal(result.valid, true)
  assert.equal(result.processable, true)
  assert.deepEqual(result.issues, [])
})

test('Req 79 reports every missing-course, slot, prerequisite, publication, clash, capacity and credit issue together', () => {
  const f = fixture()
  f.selection.mandatory.push({ id: 'missing', code: 'MATH 301', offeringId: 'missing-offering' })
  f.selection.offerings[0].isPublished = false
  f.selection.offerings[0].course.prerequisites = ['missing']
  f.selection.allowance.allowedHours = 2
  f.schedule.courses[0].labSlots = []
  f.slots[1].day = 'Monday'
  f.slots[0].assignedCount = 2
  const codes = new Set(collectScheduleIssues(f).issues.map(issue => issue.code))
  for (const code of ['MISSING_MANDATORY', 'REQUIRED_SLOTS', 'PREREQUISITES', 'UNPUBLISHED_OFFERING', 'TIMETABLE_CLASH', 'CAPACITY', 'CREDIT_ALLOWANCE']) assert.ok(codes.has(code), code)
})

test('Validation lists all timetable clash pairs, rejects wrong/deleted/duplicate slots and detects stale credits', () => {
  const f = fixture()
  f.slots.forEach(slot => { slot.day = 'Monday' })
  assert.equal(collectScheduleIssues(f).issues.filter(issue => issue.code === 'TIMETABLE_CLASH').length, 3)
  f.schedule.courses[0].lectureSlots.push('lecture', 'deleted')
  f.schedule.courses[0].creditHours = 3
  f.schedule.totalCreditHours = 3
  f.selection.offerings[0].slots = ['lecture', 'lab']
  const codes = collectScheduleIssues(f).issues.map(issue => issue.code)
  for (const code of ['DUPLICATE_SLOT', 'MISSING_SLOT', 'WRONG_SLOT_OFFERING', 'STALE_CREDITS', 'CREDIT_TOTAL']) assert.ok(codes.includes(code), code)
})

test('Approved mandatory removals stay optional and do not block review', () => {
  const f = fixture()
  f.selection.mandatory.push({ id: 'removed', offeringId: 'not-selected', removalApproved: true })
  assert.equal(collectScheduleIssues(f).valid, true)
})

test('Courses awaiting prerequisites or a later offering are deferred, but selecting one prematurely still blocks validation', () => {
  const f = fixture()
  f.selection.mandatory.push(
    { id: 'next', code: 'CSEN 601', offeringId: 'next-offering', unavailableReason: 'Complete CSEN 501 (currently taking) first.', requiredThisTerm: false },
    { id: 'spring', code: 'MATH 203', offeringId: null, unavailableReason: 'No published offering in this term.', requiredThisTerm: false },
  )
  let result = collectScheduleIssues(f)
  assert.equal(result.valid, true)
  assert.equal(result.deferredCourses.length, 2)
  assert.equal(result.issues.some(issue => issue.code === 'MISSING_MANDATORY'), false)
  f.selection.offerings[0].course.prerequisites = ['not-completed-yet']
  result = collectScheduleIssues(f)
  assert.equal(result.valid, false)
  assert.ok(result.issues.some(issue => issue.code === 'PREREQUISITES'))
})

test('Ready for review is separate from processing: unresolved payment, approvals and Pending requests block finalization', () => {
  const f = fixture()
  f.selection.offerings[0].course.creditHours = 32
  f.schedule.courses[0].creditHours = 32
  f.schedule.totalCreditHours = 32
  f.selection.approvals = [{ courses: ['course'], hours: 2 }]
  f.schedule.extraHours = { total: 2, approvalStatus: 'Approved', paymentStatus: 'Pending' }
  f.dependencies = { pendingSlotRequests: 2, pendingApprovals: 1 }
  let result = collectScheduleIssues(f)
  assert.equal(result.valid, true)
  assert.equal(result.processable, false)
  assert.deepEqual(result.issues.map(issue => issue.code), ['PAYMENT_CHOICE', 'PENDING_SLOT_REQUESTS', 'PENDING_APPROVALS'])
  f.dependencies = {}
  for (const paymentStatus of ['Paid', 'Deferred']) {
    f.schedule.extraHours.paymentStatus = paymentStatus
    assert.equal(collectScheduleIssues(f).processable, true)
  }
  f.selection.approvals = [{ courses: ['another-course'], hours: 10 }]
  result = collectScheduleIssues(f)
  assert.equal(result.valid, false)
  assert.ok(result.issues.some(issue => issue.code === 'CREDIT_ALLOWANCE'))
  assert.ok(result.issues.some(issue => issue.code === 'EXTRA_APPROVAL'))
})

test('Bachelor accompanying hours require course-specific approval/payment even below the standard allowance', () => {
  const f = fixture()
  f.student.currentSemester = 8
  f.selection.offerings[0].eligibleGroups[0].semester = 8
  f.selection.bachelorEligibility = { eligible: true }
  f.schedule.bachelorProject = { season: 'Winter' }
  f.schedule.extraHours = { total: 4, paymentStatus: 'Awaiting Approval' }
  let result = collectScheduleIssues(f)
  assert.equal(result.valid, true)
  assert.equal(result.processable, false)
  f.selection.approvals = [{ courses: ['course'], hours: 4 }]
  f.schedule.extraHours.approvalStatus = 'Approved'
  f.schedule.extraHours.paymentStatus = 'Deferred'
  assert.equal(collectScheduleIssues(f).processable, true)
})

test('review shows the student settlement stage even before the extra course is added', () => {
  const f = fixture()
  const request = { courses: [{ course: 'not-yet-added' }], settlementStatus: 'AwaitingPaymentChoice' }
  f.selection.unsettledExtraHours = [request]
  let result = collectScheduleIssues(f)
  assert.equal(result.valid, true)
  assert.equal(result.processable, false)
  assert.match(result.issues.find(issue => issue.code === 'PAYMENT_CHOICE').message, /choose payment or deferral/)
  request.settlementOption = 'PayNow'
  assert.match(collectScheduleIssues(f).issues[0].message, /complete payment/)
  request.settlementOption = 'Defer'
  assert.match(collectScheduleIssues(f).issues[0].message, /confirm deferral/)
  f.selection.unsettledExtraHours = []
  assert.equal(collectScheduleIssues(f).processable, true)
})

test('activated course coverage clears stale saved approval and payment flags', () => {
  const f = fixture()
  f.selection.offerings[0].course.creditHours = 32
  f.schedule.courses[0].creditHours = 32
  f.schedule.totalCreditHours = 32
  f.schedule.extraHours = { total: 2, approvalStatus: 'Pending', paymentStatus: 'Pending' }
  f.selection.approvals = [{ courses: ['course'], hours: 2, activatedAt: new Date() }]
  assert.equal(collectScheduleIssues(f).processable, true)
})

test('approved bachelor hours awaiting student choice show settlement rather than asking for approval again', () => {
  const f = fixture()
  f.student.currentSemester = 8
  f.selection.offerings[0].eligibleGroups[0].semester = 8
  f.selection.bachelorEligibility = { eligible: true }
  f.schedule.bachelorProject = { season: 'Winter' }
  f.schedule.extraHours = { total: 4, approvalStatus: 'Pending', paymentStatus: 'Awaiting Approval' }
  f.selection.unsettledExtraHours = [{ totalHours: 4, courses: [{ course: 'course' }], settlementStatus: 'AwaitingPaymentChoice' }]
  const result = collectScheduleIssues(f)
  assert.equal(result.processable, false)
  assert.deepEqual(result.issues.map(issue => issue.code), ['PAYMENT_CHOICE'])
})
