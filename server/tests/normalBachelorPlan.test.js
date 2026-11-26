const { test } = require('node:test')
const assert = require('node:assert/strict')
const { normalBachelorPlan, bachelorSemesterProblem } = require('../services/normalBachelorPlan')
const { eligibleOtherCourses } = require('../services/eligibleCourseService')
const { validateMandatoryPriority } = require('../services/mandatorySelectionService')
const { validateBachelorCourses } = require('../services/bachelorProjectService')

test('Normal projects use semester 8 or 10; advising projects still allow semester 9', () => {
  assert.match(bachelorSemesterProblem({ studentType: 'Normal', currentSemester: 9 }), /8 or 10/)
  assert.equal(bachelorSemesterProblem({ studentType: 'Advising', currentSemester: 9 }), null)
  for (const currentSemester of [8, 10]) assert.equal(bachelorSemesterProblem({ studentType: 'Normal', currentSemester }), null)
})

test('Saved semester choice follows the student when they progress, without changing current semester', () => {
  const student = { studentType: 'Normal', currentSemester: 8, bachelorSemester: 10 }
  assert.equal(normalBachelorPlan(student).courseworkNow, true)
  assert.equal(normalBachelorPlan(student).curriculumSemester, 10)
  assert.equal(student.currentSemester, 8)
  student.currentSemester = 10
  assert.equal(normalBachelorPlan(student).projectNow, true)
  student.bachelorSemester = 8
  assert.equal(normalBachelorPlan(student).courseworkNow, true)
  assert.equal(normalBachelorPlan(student).projectNow, false)
})

test('Exchanged semester-10 coursework includes electives but still requires prerequisites, publication and the selected season', () => {
  const student = { studentType: 'Normal', major: 'CS', currentSemester: 8, bachelorSemester: 10 }
  const term = { _id: 'spring', season: 'Spring' }
  const offering = index => ({
    _id: `offering-${index}`, term: 'spring', isPublished: true,
    eligibleGroups: [{ major: 'CS', semester: 10 }],
    course: { _id: `course-${index}`, courseCode: `C${index}`, name: `Course ${index}`, courseType: 'elective', recommendedSemester: 10, offeringSeason: ['Spring'], prerequisites: ['passed'], creditHours: 4 },
  })
  const offerings = Array.from({ length: 7 }, (_, index) => offering(index))
  offerings[1].course.prerequisites = ['unmet']
  offerings[2].isPublished = false
  offerings[3].course.offeringSeason = ['Winter']
  offerings[4].eligibleGroups = [{ major: 'DMET', semester: 10 }]
  offerings[5].course.recommendedSemester = 7
  offerings[6].course.recommendedSemester = 9
  const selection = { mandatory: [], offerings, completed: new Set(['passed']), allowance: { allowedHours: 24 }, approvals: [] }
  assert.deepEqual(eligibleOtherCourses(student, term, selection).map(course => course.offeringId), ['offering-0'])
  assert.deepEqual(eligibleOtherCourses({ ...student, bachelorSemester: 8 }, term, selection).map(course => course.offeringId), ['offering-0'])
  assert.deepEqual(eligibleOtherCourses({ ...student, studentType: 'Advising' }, term, selection).map(course => course.offeringId), ['offering-0'])
  // Coursework is a regular semester; the project semester keeps the four-course/category limits.
  const courses = Array.from({ length: 5 }, (_, index) => ({ _id: String(index), name: 'Core course', courseType: 'core', creditHours: 4 }))
  assert.equal(validateMandatoryPriority(selection, courses), null)
  assert.match(validateBachelorCourses(courses), /four courses/)
})
