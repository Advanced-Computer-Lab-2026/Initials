const { test } = require('node:test')
const assert = require('node:assert/strict')
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const User = require('../models/User')
const Student = require('../models/Student')
const Curriculum = require('../models/Curriculum')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const Registration = require('../models/Registration')
const CourseOffering = require('../models/CourseOffering')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const approvalsService = require('../services/advisingApprovals')
const app = require('../src/app')

test('Req 63 saves mandatory courses first and requires real scoped extra-hour approval', async () => {
  const id = number => String(number).padStart(24, '0')
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'mandatory-selection-test-secret'
  const accounts = [{ _id: id(1), role: 'coordinator', isActive: true }, { _id: id(2), role: 'ta', inAdvisingSystem: true, isActive: true }, { _id: id(3), role: 'student', isActive: true }]
  const student = { _id: id(10), role: 'student', studentType: 'Advising', isActive: true, currentSemester: 7, gpa: 2, major: 'CS', curriculum: id(11) }
  const term = { _id: id(20), season: 'Winter', academicYear: '2026-2027' }
  const courses = [1, 2, 3].map(number => ({ _id: id(30 + number), courseCode: `C${number}`, name: `Course ${number}`, courseType: 'core', creditHours: number < 3 ? 14 : 4, recommendedSemester: 3, prerequisites: [] }))
  const offerings = courses.map((course, index) => ({ _id: id(40 + index), course, term: term._id, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 7 }] }))
  const curriculum = { requirements: courses.slice(0, 2).map(course => ({ key: course.courseCode, courseIds: [course._id], requiredCount: 1 })) }
  const results = courses.slice(0, 2).map(course => ({ course: course._id, outcome: 'failed', countsTowardCompletion: false }))
  let removed = []
  let approvals = []
  let actions = []
  let released = []
  let schedule = { _id: id(50), status: 'Draft', courses: [], totalCreditHours: 0, async save() { return this } }
  const targets = [[User, 'findById'], [Student, 'findOne'], [Curriculum, 'findById'], [Course, 'find'], [CourseResult, 'find'],
    [Registration, 'find'], [CourseOffering, 'find'], [StudentSchedule, 'findOne'], [Term, 'findById'], [WorkflowAction, 'aggregate'],
    [WorkflowAction, 'create'], [Slot, 'updateMany'], [mongoose, 'startSession'], [approvalsService, 'getApprovedMandatoryCourseIds'], [approvalsService, 'getExtraHoursApprovals']]
  const originals = targets.map(([target, key]) => target[key])
  User.findById = userId => ({ select: async () => accounts.find(user => user._id === String(userId)) })
  Student.findOne = () => ({ lean: async () => student })
  Curriculum.findById = () => ({ lean: async () => curriculum })
  Course.find = () => ({ lean: async () => courses })
  CourseResult.find = () => ({ lean: async () => results })
  Registration.find = () => ({ lean: async () => [] })
  CourseOffering.find = () => ({ populate: () => ({ lean: async () => offerings.filter(row => row.isPublished) }) })
  StudentSchedule.findOne = () => ({ lean: async () => schedule, session: async () => schedule })
  Term.findById = value => ({ lean: async () => value === term._id ? term : null })
  WorkflowAction.aggregate = async () => []
  WorkflowAction.create = async rows => { actions.push(...rows); return rows }
  Slot.updateMany = async filter => { released.push(...filter._id.$in.map(String)) }
  approvalsService.getApprovedMandatoryCourseIds = async () => removed
  approvalsService.getExtraHoursApprovals = async () => approvals
  mongoose.startSession = async () => ({ async withTransaction(work) {
    const before = structuredClone({ courses: schedule.courses, totalCreditHours: schedule.totalCreditHours, extraHours: schedule.extraHours })
    try { await work() } catch (error) { Object.assign(schedule, before); throw error }
  }, async endSession() {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/advising-drafts/${student._id}/mandatory-courses`
  const request = (user, ids) => fetch(base + (ids ? '' : `?termId=${term._id}`), {
    method: ids ? 'PUT' : 'GET', headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) },
    ...(ids ? { body: JSON.stringify({ termId: term._id, offeringIds: ids }) } : {}),
  })
  const assignment = index => ({ courseOffering: offerings[index]._id, creditHours: courses[index].creditHours, lectureSlots: [], tutorialSlots: [], labSlots: [] })
  try {
    assert.equal((await request(null)).status, 401)
    assert.equal((await request(accounts[2], [offerings[0]._id])).status, 403)
    const initial = await (await request(accounts[0])).json()
    assert.equal(initial.candidates.length, 2)
    assert.equal(initial.allowedHours, 28)
    assert.equal((await request(accounts[1], [offerings[0]._id, offerings[1]._id])).status, 200)
    assert.equal(schedule.totalCreditHours, 28)
    assert.equal(actions[0].action, 'DRAFT_SAVED')
    assert.equal((await request(accounts[0], [offerings[2]._id])).status, 400)
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[0]._id])).status, 400)

    schedule.courses = [assignment(0), assignment(2)]
    assert.equal((await request(accounts[0], [offerings[0]._id])).status, 409) // Optional course cannot precede the second mandatory course.
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409) // 32 hours requires approval.
    approvals = [{ courses: [id(99)], hours: 10 }]
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409)
    approvals = [{ courses: [courses[2]._id], hours: 4 }]
    results.push({ course: courses[2]._id, outcome: 'passed', countsTowardCompletion: true })
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409)
    results.pop()
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 200)
    assert.equal(schedule.totalCreditHours, 32)
    assert.equal(schedule.extraHours.approvalStatus, 'Approved')
    assert.equal(schedule.extraHours.total, 4)
    student.gpa = 3.7
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409)
    student.gpa = 2
    removed = [courses[1]._id]
    const exempted = await (await request(accounts[0])).json()
    assert.equal(exempted.candidates.length, 1)
    removed = []

    schedule.courses = [assignment(0)]
    schedule.courses[0].lectureSlots = [id(60)]
    assert.equal((await request(accounts[0], [])).status, 200)
    assert.deepEqual(released, [id(60)])
    schedule.status = 'Processed'
    assert.equal((await request(accounts[0], [offerings[0]._id])).status, 409)
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
    await new Promise(resolve => server.close(resolve))
  }
})
