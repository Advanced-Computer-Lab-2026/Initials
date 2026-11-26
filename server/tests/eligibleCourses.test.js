const { test } = require('node:test')
const assert = require('node:assert/strict')
const { eligibleOtherCourses } = require('../services/eligibleCourseService')
const { offeringProblem } = require('../services/bachelorProjectService')

test('later same-parity courses work in both the optional picker and bachelor validation, with prerequisites enforced', () => {
  for (const [studentSemester, courseSemester, season] of [[8, 10, 'Spring'], [5, 9, 'Winter']]) {
    const student = { studentType: 'Advising', major: 'CS', currentSemester: studentSemester }
    const course = { _id: 'future', name: 'Future core', courseCode: 'CSEN X', courseType: 'core', creditHours: 4, recommendedSemester: courseSemester, prerequisites: [], offeringSeason: [season] }
    const offering = { _id: 'offering', term: 'term', isPublished: true, course, eligibleGroups: [{ major: 'CS', semester: courseSemester }] }
    const selection = { offerings: [offering], mandatory: [], completed: new Set() }
    const term = { _id: 'term', season }
    assert.equal(eligibleOtherCourses(student, term, selection).length, 1)
    assert.equal(offeringProblem(offering, student, selection.completed), null)
    course.prerequisites = ['prerequisite']
    assert.equal(eligibleOtherCourses(student, term, selection).length, 0)
    assert.match(offeringProblem(offering, student, selection.completed), /Prerequisites/)
    selection.completed.add('prerequisite')
    assert.equal(eligibleOtherCourses(student, term, selection).length, 1)
    assert.equal(offeringProblem(offering, student, selection.completed), null)
    course.recommendedSemester--
    assert.equal(eligibleOtherCourses(student, term, selection).length, 0)
    assert.match(offeringProblem(offering, student, selection.completed), /major and semester/)
  }
})

function fixture() {
  const student = { major: 'CS', currentSemester: 5 }
  const term = { _id: 'winter', season: 'Winter' }
  const offerings = Array.from({ length: 12 }, (_, index) => ({
    _id: `offering-${index}`, term: 'winter', isPublished: true,
    eligibleGroups: [{ major: 'CS', semester: 5 }],
    course: { _id: `course-${index}`, courseCode: `C${String(index).padStart(2, '0')}`, name: `Course ${index}`, courseType: index === 0 ? 'elective' : 'core', creditHours: 4, prerequisites: [], offeringSeason: ['Winter'], recommendedSemester: 3 },
  }))
  return { student, term, selection: { offerings, completed: new Set(['course-1', 'prerequisite']), mandatory: [{ id: 'course-2' }] } }
}

test('Req 70 excludes completed, mandatory, unpublished, unmet prerequisite, wrong-season and opposite-parity courses', () => {
  const { student, term, selection } = fixture()
  selection.offerings[3].isPublished = false
  selection.offerings[4].course.prerequisites = ['missing-prerequisite']
  selection.offerings[5].course.offeringSeason = ['Spring']
  selection.offerings[6].course.recommendedSemester = 6
  selection.offerings[7].eligibleGroups = [{ major: 'DMET', semester: 5 }]
  selection.offerings[8].eligibleGroups = [{ major: 'CS', semester: 3 }]
  selection.offerings[9].term = 'different-term'
  selection.offerings[10].course = null
  selection.offerings[11].course.prerequisites = ['prerequisite']
  const result = eligibleOtherCourses(student, term, selection, null)
  assert.deepEqual(result.map(course => course.courseId), ['course-0', 'course-8', 'course-11'])
  assert.equal(result[0].courseType, 'elective')
})

test('Req 70 includes published retakes within progression and marks existing optional selections', () => {
  const { student, term, selection } = fixture()
  const result = eligibleOtherCourses(student, term, selection, { courses: [{ courseOffering: 'offering-0' }] })
  assert.equal(result.find(course => course.courseId === 'course-0').alreadySelected, true)
  assert.equal(result.find(course => course.courseId === 'course-3').alreadySelected, false)
  selection.mandatory = [] // An approved removal changes the designation, not academic prerequisites.
  assert.ok(eligibleOtherCourses(student, term, selection).some(course => course.courseId === 'course-2'))
})

test('Req 70 handles Spring and rejects incomplete catalogue metadata', () => {
  const { student, term, selection } = fixture()
  term.season = 'Spring'
  selection.offerings.forEach(offering => { offering.course.offeringSeason = ['Winter', 'Spring'] })
  assert.ok(eligibleOtherCourses(student, term, selection).length > 0)
  selection.offerings.forEach(offering => { offering.course.recommendedSemester = null })
  assert.deepEqual(eligibleOtherCourses(student, term, selection), [])
})

test('A bachelor draft lists only core courses and the permitted humanities in the shared course picker', () => {
  const { student, term, selection } = fixture()
  selection.offerings[3].course = { ...selection.offerings[3].course, courseType: 'huma', name: 'German III' }
  selection.offerings[4].course = { ...selection.offerings[4].course, courseType: 'huma', name: 'Academic Writing' }
  const schedule = { bachelorProject: { season: 'Winter' }, courses: [] }
  const result = eligibleOtherCourses(student, term, selection, schedule)
  assert.ok(!result.some(course => course.courseId === 'course-0')) // Ordinary elective.
  assert.ok(!result.some(course => course.courseId === 'course-4')) // General humanities are not all permitted.
  assert.equal(result.find(course => course.courseId === 'course-3').bachelorCategory, 'humanities')
  assert.equal(result.find(course => course.courseId === 'course-5').bachelorCategory, 'core')
})
