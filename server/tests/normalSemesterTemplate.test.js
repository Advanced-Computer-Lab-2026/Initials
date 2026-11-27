const notifications = require('../services/notificationDispatcher')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const ScheduleTemplate = require('../models/ScheduleTemplate')
const CourseResult = require('../models/CourseResult')
const { Slot } = require('../models/Slot')
const { assignStudentToGroup } = require('../controllers/studentScheduleController')

test('Deferring the project assigns semester-10 coursework to semester 8 without the project course cap; prerequisites still block assignment', async t => {
  t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 }))
  const id = n => String(n).padStart(24, '0')
  const student = { _id: id(1), studentType: 'Normal', currentSemester: 8, bachelorSemester: 10, major: 'CS', isActive: true }
  const term = id(2)
  const slots = Array.from({ length: 5 }, (_, index) => ({
    _id: id(10 + index), type: 'lecture', assignedCount: 0,
    courseOffering: {
      _id: id(20 + index), term, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 10 }],
      course: { _id: id(30 + index), courseCode: `C${index}`, creditHours: 4, recommendedSemester: 10, prerequisites: [id(9)] },
    },
  }))
  let completed = [{ course: id(9) }]
  let saved
  const targets = [[Student, 'findById'], [Student, 'updateOne'], [StudentSchedule, 'findOne'], [StudentSchedule, 'findById'], [StudentSchedule, 'create'], [ScheduleTemplate, 'findOne'], [CourseResult, 'find'], [Slot, 'updateMany'], [Slot, 'findOneAndUpdate'], [mongoose, 'startSession']]
  const originals = targets.map(([model, method]) => model[method])
  Student.findById = async () => student
  Student.updateOne = async filter => {
    assert.equal(filter.bachelorSemester, 10)
    return { matchedCount: 1 }
  }
  StudentSchedule.findOne = async () => null
  StudentSchedule.create = async rows => { saved = { _id: id(40), ...rows[0] }; return [saved] }
  StudentSchedule.findById = () => {
    const query = { populate() { return query }, then(resolve) { return Promise.resolve(saved).then(resolve) } }
    return query
  }
  ScheduleTemplate.findOne = filter => ({ populate: async () => filter.semester === 10 ? { _id: id(3), slots } : null })
  CourseResult.find = () => ({ lean: async () => completed })
  Slot.updateMany = async () => ({ modifiedCount: 0 })
  Slot.findOneAndUpdate = async (filter, update, options) => {
    assert.ok(options.session)
    assert.deepEqual(filter.$expr, { $lt: ['$assignedCount', '$capacity'] })
    const slot = slots.find(row => row._id === filter._id)
    slot.assignedCount += update.$inc.assignedCount
    return slot
  }
  mongoose.startSession = async () => ({ withTransaction: async work => work(), endSession: async () => {} })
  async function request() {
    const res = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
    await assignStudentToGroup({ params: { studentId: student._id }, body: { term, studyGroup: '1' } }, res)
    return res
  }
  try {
    const result = await request()
    assert.equal(result.code, 201)
    assert.equal(saved.courses.length, 5)
    assert.equal(saved.totalCreditHours, 20)
    assert.equal(saved.status, 'Processed')
    assert.equal(notifications.safeEmit.mock.calls[0].arguments[0], 'SCHEDULE_PROCESSED')
    assert.equal(notifications.safeEmit.mock.calls[0].arguments[1].studentId, student._id)
    assert.equal(student.currentSemester, 8)
    assert.ok(slots.every(slot => slot.assignedCount === 1))
    for (const semester of [7, 9]) {
      slots[0].courseOffering.course.recommendedSemester = semester
      assert.equal((await request()).code, 409)
      assert.ok(slots.every(slot => slot.assignedCount === 1))
    }
    slots[0].courseOffering.course.recommendedSemester = 10
    completed = []
    assert.equal((await request()).code, 409)
    assert.ok(slots.every(slot => slot.assignedCount === 1))
    student.bachelorSemester = 8
    assert.equal((await request()).code, 404) // A semester-10 template is not used without the exchange.
  } finally {
    targets.forEach(([model, method], index) => { model[method] = originals[index] })
  }
})
