const { test } = require('node:test')
const assert = require('node:assert/strict')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const { getProcessedWeeklySchedule } = require('../controllers/weeklyScheduleController')

test('Saved advising drafts show real courses and missing slots to staff, while students cannot see drafts', async () => {
  const studentId = '000000000000000000000001'
  const termId = '000000000000000000000002'
  const courseId = '000000000000000000000003'
  const originalStudent = Student.findById
  const originalSchedule = StudentSchedule.findOne
  const originalActions = WorkflowAction.aggregate
  let action = 'DRAFT_SAVED'
  const schedule = {
    _id: '000000000000000000000004', term: { _id: termId, season: 'Winter', academicYear: '2026-2027' },
    status: 'Draft', bachelorProject: { season: 'Winter' }, extraHours: { total: 6, approvalStatus: 'Pending' },
    courses: [{ courseOffering: {
      _id: courseId, slots: [], course: { courseCode: 'CSEN 501', name: 'Data Base I', lectureHours: 2, tutorialHours: 2, labHours: 2 },
    }, creditHours: 6, lectureSlots: [], tutorialSlots: [], labSlots: [] }],
  }
  Student.findById = () => ({ select: async () => ({ _id: studentId, studentId: '58-2001', studentType: 'Advising', fullName: 'Nour Ibrahim' }) })
  StudentSchedule.findOne = () => {
    const query = { populate() { return query }, then(resolve, reject) { return Promise.resolve(schedule).then(resolve, reject) } }
    return query
  }
  WorkflowAction.aggregate = async pipeline => {
    assert.ok(pipeline.some(step => step.$match?.$or?.some(filter => String(filter.term) === termId)))
    return [{ _id: studentId, action }]
  }
  async function request(user) {
    const res = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
    await getProcessedWeeklySchedule({ params: { studentId }, query: { termId }, user }, res)
    return res
  }
  try {
    let res = await request({ role: 'coordinator' })
    assert.equal(res.code, 200)
    assert.equal(res.body.schedule.complete, false)
    assert.equal(res.body.schedule.missing.length, 3)
    assert.equal(res.body.schedule.courses[0].courseCode, 'CSEN 501')
    assert.equal(res.body.schedule.bachelorProject.season, 'Winter')
    assert.equal((await request({ role: 'student', _id: studentId })).code, 404)
    schedule.courses = []
    res = await request({ role: 'coordinator' })
    assert.equal(res.code, 200)
    assert.equal(res.body.schedule.complete, true)
    schedule.bachelorProject = null
    res = await request({ role: 'coordinator' })
    assert.equal(res.code, 200)
    assert.equal(res.body.schedule.complete, false)
    assert.deepEqual(res.body.schedule.missing, ['Course selection'])
    schedule.bachelorProject = { season: 'Winter' }
    action = 'SENT_FOR_REVIEW'
    assert.equal((await request({ role: 'student', _id: studentId })).code, 200)
  } finally {
    Student.findById = originalStudent
    StudentSchedule.findOne = originalSchedule
    WorkflowAction.aggregate = originalActions
  }
})

test('Normal bachelor drafts show missing slots to staff and stay hidden from students', async () => {
  const studentId = '000000000000000000000011'
  const termId = '000000000000000000000012'
  const originalStudent = Student.findById
  const originalSchedule = StudentSchedule.findOne
  const schedule = {
    _id: '000000000000000000000013', status: 'Draft',
    term: { _id: termId, season: 'Spring', academicYear: '2026-2027' },
    bachelorProject: { season: 'Spring' },
    courses: [{ courseOffering: {
      _id: '000000000000000000000014', slots: [],
      course: { courseCode: 'CSEN 501', name: 'Databases', lectureHours: 2, tutorialHours: 2, labHours: 0 },
    }, creditHours: 6, lectureSlots: [], tutorialSlots: [], labSlots: [] }],
  }
  Student.findById = () => ({ select: async () => ({ _id: studentId, studentType: 'Normal', currentSemester: 8 }) })
  StudentSchedule.findOne = filter => {
    const value = filter.status && filter.status !== schedule.status ? null : schedule
    const query = { populate() { return query }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject) } }
    return query
  }
  async function request(user) {
    const res = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
    await getProcessedWeeklySchedule({ params: { studentId }, query: { termId }, user }, res)
    return res
  }
  try {
    for (const staff of [{ role: 'coordinator' }, { role: 'ta', inAdvisingSystem: true }]) {
      const result = await request(staff)
      assert.equal(result.code, 200)
      assert.equal(result.body.schedule.status, 'Draft')
      assert.equal(result.body.schedule.visibleToStudent, false)
      assert.equal(result.body.schedule.missing.length, 2)
    }
    assert.equal((await request({ role: 'student', _id: studentId })).code, 404)
    assert.equal((await request({ role: 'ta', inAdvisingSystem: false })).code, 403)
  } finally {
    Student.findById = originalStudent
    StudentSchedule.findOne = originalSchedule
  }
})
