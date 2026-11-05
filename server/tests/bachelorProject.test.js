const { test } = require('node:test')
const assert = require('node:assert/strict')
const { courseCategory, validateBachelorCourses, extraHoursFor } = require('../services/bachelorProjectService')
const StudentSchedule = require('../models/StudentSchedule')

const course = (id, name, courseType = 'core') => ({ _id: String(id), name, courseType, creditHours: 4 })

test('Req 60 uses the specified humanities list rather than every huma course', () => {
  for (const name of ['German 1', 'German 4', 'Seminar', 'Introduction to Management', 'Project Management']) {
    assert.equal(courseCategory(course(1, name, 'huma')), 'humanities')
  }
  assert.equal(courseCategory(course(1, 'Research Paper Writing', 'huma')), null)
  assert.equal(courseCategory(course(1, 'Machine Learning', 'elective')), null)
})

test('Req 60 allows zero courses or two core plus two humanities', () => {
  assert.equal(validateBachelorCourses([]), null)
  const courses = [course(1, 'Math'), course(2, 'Physics'), course(3, 'German 1', 'huma'), course(4, 'Seminar', 'huma')]
  assert.equal(validateBachelorCourses(courses), null)
  assert.deepEqual(extraHoursFor(courses), { total: 16, approvalStatus: 'Pending', paymentStatus: 'Awaiting Approval' })
  assert.deepEqual(extraHoursFor([]), { total: 0, approvalStatus: 'Not Required', paymentStatus: 'Not Required' })
})

test('Req 60 rejects category limits, duplicates, invalid hours and more than four courses', () => {
  assert.match(validateBachelorCourses([course(1, 'Math'), course(2, 'Physics'), course(3, 'Databases')]), /two core/)
  assert.match(validateBachelorCourses([course(1, 'German 1'), course(2, 'German 2'), course(3, 'Seminar')]), /two humanities/)
  assert.match(validateBachelorCourses([course(1, 'Math'), course(1, 'Math')]), /twice/)
  assert.match(validateBachelorCourses([course(1, 'RPW', 'huma')]), /Only core/)
  assert.match(validateBachelorCourses([{ ...course(1, 'Math'), creditHours: -1 }]), /invalid credit/)
  assert.match(validateBachelorCourses([1, 2, 3, 4, 5].map(id => course(id, 'Math'))), /four courses/)
})

test('Req 60 draft permits a project without timetable slots; processed schedules still require placement', async () => {
  const draft = new StudentSchedule({ student: '000000000000000000000001', term: '000000000000000000000002', status: 'Draft', bachelorProject: { season: 'Winter' }, totalCreditHours: 0 })
  await draft.validate()
  draft.bachelorProject.season = 'Summer Round 1'
  await assert.rejects(draft.validate(), /season/)
  draft.bachelorProject.season = 'Spring'
  draft.status = 'Processed'
  await assert.rejects(draft.validate(), /template|studyGroup|processedAt/)
})
