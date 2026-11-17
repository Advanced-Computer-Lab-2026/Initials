const { test } = require('node:test')
const assert = require('node:assert/strict')
const { calculateAllowance, calculateBachelorEligibility } = require('../services/advisingEligibility')

test('Req 59 semester boundaries, GPA boundary and rounding', () => {
  for (const [semester, standard, reduced] of [[3,34,26],[4,34,26],[5,30,23],[6,30,23],[7,28,21],[8,24,18],[12,24,18]]) {
    assert.equal(calculateAllowance({ currentSemester: semester, gpa: 3.69 }).allowedHours, standard)
    const probation = calculateAllowance({ currentSemester: semester, gpa: 3.7 })
    assert.equal(probation.allowedHours, reduced)
    assert.equal(probation.increaseAllowed, false)
  }
  for (const student of [{ currentSemester: 2, gpa: 2 }, { currentSemester: 5 }, { currentSemester: 5, gpa: null }]) {
    assert.equal(calculateAllowance(student).allowedHours, null)
  }
})

function fixture() {
  const courses = ['English for Academic Purposes', 'Research Paper Writing', 'Algorithms', 'Math', 'Physics'].map((name, i) => ({ _id: String(i), courseCode: `C${i}`, name, recommendedSemester: i + 1 }))
  const curriculum = { requirements: courses.map(course => ({ courseIds: [course._id], requiredCount: 1 })) }
  const results = courses.map(course => ({ course: course._id, outcome: 'passed', countsTowardCompletion: true }))
  return { courses, curriculum, results }
}
function evaluate(f) { return calculateBachelorEligibility(f.curriculum, f.courses, f.results) }

test('Req 59 completed courses and the one/two/three failed-course exception', () => {
  const f = fixture()
  assert.equal(evaluate(f).eligible, true)
  for (let i = 2; i < 5; i++) {
    f.results[i] = { course: String(i), outcome: 'failed', countsTowardCompletion: false }
    assert.equal(evaluate(f).eligible, i < 4)
  }
})

test('English including RPW must be complete, even with only one failure', () => {
  for (const i of [0, 1]) {
    const f = fixture()
    f.results[i] = { course: String(i), outcome: 'failed', countsTowardCompletion: false }
    assert.equal(evaluate(f).eligible, false)
  }
})

test('Never-taken and incomplete courses cannot use failed-course exception', () => {
  const f = fixture()
  f.results.pop()
  assert.equal(evaluate(f).eligible, false)
  f.results.push({ course: '4', outcome: 'incomplete', countsTowardCompletion: false })
  assert.equal(evaluate(f).eligible, false)
})

test('Repeated failures count once, and an eventual pass clears the failure', () => {
  const f = fixture()
  f.results[2] = { course: '2', outcome: 'failed', countsTowardCompletion: false }
  f.results.push({ ...f.results[2] })
  assert.equal(evaluate(f).outstandingFailedCourses.length, 1)
  f.results.push({ course: '2', outcome: 'passed', countsTowardCompletion: true })
  assert.equal(evaluate(f).outstandingFailedCourses.length, 0)
})

test('Incomplete or ambiguous curriculum produces unknown eligibility', () => {
  const f = fixture()
  assert.equal(calculateBachelorEligibility(null, f.courses, f.results).eligible, null)
  assert.equal(calculateBachelorEligibility(f.curriculum, f.courses.slice(1), f.results).eligible, null)
  f.curriculum.requirements.push(f.curriculum.requirements[0])
  assert.equal(evaluate(f).eligible, null)
})

test('English requirements beyond semester 6 still apply', () => {
  const f = fixture()
  f.courses[1].recommendedSemester = 8
  f.results[1] = { course: '1', outcome: 'failed', countsTowardCompletion: false }
  assert.equal(evaluate(f).eligible, false)
})

test('Named English courses cannot use the one-or-two failed-course exception', () => {
  for (const name of ['English for Academic Purposes', 'Scientific Methods', 'Communication and Presentation Skills', 'Research Paper Writing']) {
    const f = fixture()
    f.courses[2].name = name
    f.results[2] = { course: '2', outcome: 'failed', countsTowardCompletion: false }
    assert.equal(evaluate(f).eligible, false)
  }
})

test('Academic Writing is an ordinary course and may use the failed-course exception', () => {
  const f = fixture()
  f.courses[2].name = 'Academic Writing'
  f.courses[2].courseCode = 'HUMA 101'
  f.results[2] = { course: '2', outcome: 'failed', countsTowardCompletion: false }
  assert.equal(evaluate(f).eligible, true)
})

test('A group containing completed English and an outstanding core course remains eligible', () => {
  const f = fixture()
  f.curriculum.requirements = [{ courseIds: ['0', '1', '2', '3', '4'], requiredCount: 5 }]
  f.results[4] = { course: '4', outcome: 'failed', countsTowardCompletion: false }
  assert.equal(evaluate(f).eligible, true)
})
