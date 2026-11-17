const { test } = require('node:test')
const assert = require('node:assert/strict')
const { buildMandatoryCandidates } = require('../services/mandatoryCourseService')
const { approvedHoursFor, validateMandatoryPriority } = require('../services/mandatorySelectionService')

const course = (id, creditHours) => ({ _id: id, courseCode: id, name: id, creditHours, recommendedSemester: 2 })

test('Mandatory candidates share failed, unattended, completed and approved-removal rules', () => {
  const courses = [course('failed', 6), course('unattended', 4), course('passed', 6), course('current', 4)]
  const curriculum = { requirements: courses.map(course => ({ key: course._id, courseIds: [course._id], requiredCount: 1 })) }
  const results = [
    { course: 'failed', outcome: 'failed', countsTowardCompletion: false },
    { course: 'passed', outcome: 'failed', countsTowardCompletion: false },
    { course: 'passed', outcome: 'passed', countsTowardCompletion: true },
    { course: 'deleted-old-course', outcome: 'passed', countsTowardCompletion: true },
  ]
  const candidates = buildMandatoryCandidates({ currentSemester: 5 }, curriculum, courses, results, [{ course: 'current' }])
  assert.deepEqual(candidates.map(course => course.id), ['failed', 'unattended'])
  assert.deepEqual(buildMandatoryCandidates({ currentSemester: 5 }, curriculum, courses, results, [{ course: 'current' }], ['failed']).map(course => course.id), ['unattended'])
  assert.throws(() => buildMandatoryCandidates({ currentSemester: 5 }, null, courses, results, []), /incomplete/)
})

test('Mandatory courses consume the allowance and available mandatory courses precede optional courses', () => {
  const mandatory = course('required', 28)
  const optional = course('optional', 4)
  const selection = { mandatory: [{ id: 'required', unavailableReason: null }], allowance: { allowedHours: 28, increaseAllowed: true }, approvals: [] }
  assert.equal(validateMandatoryPriority(selection, [mandatory]), null)
  assert.match(validateMandatoryPriority(selection, [optional]), /mandatory courses before/)
  assert.match(validateMandatoryPriority(selection, [mandatory, optional]), /Approved extra hours/)
  selection.approvals = [{ courses: ['optional'], hours: 4 }]
  assert.equal(validateMandatoryPriority(selection, [mandatory, optional]), null)
  selection.allowance.increaseAllowed = false
  assert.match(validateMandatoryPriority(selection, [mandatory, optional]), /Approved extra hours/)
})

test('Extra-hour approvals are course-specific, cannot be counted twice, and never exceed 34 hours', () => {
  const courses = [course('required', 28), course('optional', 6)]
  const selection = { mandatory: [{ id: 'required', unavailableReason: null }], allowance: { allowedHours: 28, increaseAllowed: true }, approvals: [{ courses: ['unrelated'], hours: 20 }] }
  assert.match(validateMandatoryPriority(selection, courses), /Approved extra hours/)
  selection.approvals = [{ courses: ['optional'], hours: 6 }, { courses: ['optional'], hours: 6 }]
  assert.equal(approvedHoursFor(courses, selection.approvals), 6)
  assert.equal(validateMandatoryPriority(selection, courses), null)
  assert.match(validateMandatoryPriority(selection, [course('required', 30), course('optional', 6)]), /Approved extra hours/)
})

test('Mandatory courses not offered in this term do not block the other term selection', () => {
  const selection = { mandatory: [{ id: 'spring-only', unavailableReason: 'No published offering in this term.' }], allowance: { allowedHours: 28, increaseAllowed: true }, approvals: [] }
  assert.equal(validateMandatoryPriority(selection, [course('winter', 6)]), null)
})
