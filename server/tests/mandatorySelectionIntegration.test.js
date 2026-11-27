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
  const courses = [1, 2, 3].map(number => ({ _id: id(30 + number), courseCode: `C${number}`, name: `Course ${number}`, courseType: number === 3 ? 'elective' : 'core', creditHours: number < 3 ? 14 : 4, recommendedSemester: 3, offeringSeason: ['Winter'], prerequisites: [] }))
  const offerings = courses.map((course, index) => ({ _id: id(40 + index), course, term: term._id, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 7 }] }))
  const curriculum = { requirements: courses.slice(0, 2).map(course => ({ key: course.courseCode, courseIds: [course._id], requiredCount: 1 })) }
  const results = courses.slice(0, 2).map(course => ({ course: course._id, outcome: 'failed', countsTowardCompletion: false }))
  let removed = []
  let approvals = []
  let unsettled = []
  let actions = []
  let released = []
  let schedule = { _id: id(50), status: 'Draft', courses: [], totalCreditHours: 0, async save() { return this } }
  const targets = [[User, 'findById'], [Student, 'findOne'], [Curriculum, 'findById'], [Course, 'find'], [CourseResult, 'find'],
    [Registration, 'find'], [CourseOffering, 'find'], [StudentSchedule, 'findOne'], [Term, 'findById'], [WorkflowAction, 'aggregate'],
    [WorkflowAction, 'create'], [Slot, 'updateMany'], [mongoose, 'startSession'], [approvalsService, 'getApprovedMandatoryCourseIds'], [approvalsService, 'getExtraHoursApprovals'], [approvalsService, 'getUnsettledExtraHoursRequests']]
  const originals = targets.map(([target, key]) => target[key])
  User.findById = userId => ({ select: async () => accounts.find(user => user._id === String(userId)) })
  Student.findOne = () => ({ lean: async () => student })
  Curriculum.findById = () => ({ lean: async () => curriculum })
  Course.find = () => ({ lean: async () => courses })
  CourseResult.find = () => ({ lean: async () => results })
  Registration.find = () => ({ lean: async () => [] })
  CourseOffering.find = () => ({ populate: () => ({ lean: async () => offerings }) })
  StudentSchedule.findOne = () => ({ lean: async () => schedule, session: async () => schedule })
  Term.findById = value => ({ lean: async () => value === term._id ? term : null })
  WorkflowAction.aggregate = async () => []
  WorkflowAction.create = async rows => { actions.push(...rows); return rows }
  Slot.updateMany = async filter => { released.push(...filter._id.$in.map(String)) }
  approvalsService.getApprovedMandatoryCourseIds = async () => removed
  approvalsService.getExtraHoursApprovals = async () => approvals
  approvalsService.getUnsettledExtraHoursRequests = async () => unsettled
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
  async function eligible(user, termId = term._id) {
    const response = await fetch(base.replace('/mandatory-courses', '/eligible-courses') + `?termId=${termId}`, {
      headers: user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {},
    })
    return { status: response.status, data: await response.json() }
  }
  const optional = (user, index, removing = false) => fetch(base.replace('/mandatory-courses', '/courses') + (removing ? `/${offerings[index]._id}?termId=${term._id}` : ''), {
    method: removing ? 'DELETE' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) },
    ...(!removing ? { body: JSON.stringify({ termId: term._id, offeringId: offerings[index]._id }) } : {}),
  })
  try {
    assert.equal((await request(null)).status, 401)
    assert.equal((await request(accounts[2], [offerings[0]._id])).status, 403)
    const initial = await (await request(accounts[0])).json()
    assert.equal(initial.candidates.length, 2)
    assert.equal(initial.allowedHours, 28)
    assert.equal((await eligible(null)).status, 401)
    assert.equal((await eligible(accounts[2])).status, 403)
    assert.equal((await eligible(accounts[0], 'invalid')).status, 400)
    for (const user of accounts.slice(0, 2)) {
      const response = await eligible(user)
      assert.equal(response.status, 200)
      assert.deepEqual(response.data.courses.map(course => course.code), ['C3'])
      assert.equal(response.data.courses[0].alreadySelected, false)
    }
    assert.equal(actions.length, 0) // Viewing eligibility does not write a draft or workflow event.
    assert.equal((await request(accounts[1], [offerings[0]._id, offerings[1]._id])).status, 200)
    assert.equal(schedule.totalCreditHours, 28)
    assert.equal(actions[0].action, 'DRAFT_SAVED')
    assert.equal((await request(accounts[0], [offerings[2]._id])).status, 400)
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[0]._id])).status, 400)

    schedule.courses = [assignment(0), assignment(2)]
    assert.equal((await eligible(accounts[0])).data.courses[0].alreadySelected, true)
    assert.equal((await request(accounts[0], [offerings[0]._id])).status, 409) // Optional course cannot precede the second mandatory course.
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409) // Unsettled extra hours cannot be selected.
    approvals = [{ courses: [id(99)], hours: 10 }]
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 409)
    approvals = [{ courses: [courses[2]._id], hours: 4 }]
    results.push({ course: courses[2]._id, outcome: 'passed', countsTowardCompletion: true })
    assert.deepEqual((await eligible(accounts[0])).data.courses, [])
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
    assert.deepEqual(exempted.candidates.map(course => course.id), [courses[0]._id])
    for (const user of accounts.slice(0, 2)) {
      const list = (await eligible(user)).data
      assert.deepEqual(list.courses.map(course => course.code), ['C2', 'C3'])
      const optionalCourse = list.selectedCourses.find(course => course.courseId === courses[1]._id)
      assert.equal(optionalCourse.removable, true)
      assert.equal(list.missingMandatory, 0)
    }
    assert.equal((await request(accounts[0], [offerings[0]._id])).status, 200)
    assert.ok(schedule.courses.some(course => course.courseOffering === offerings[1]._id))
    assert.equal((await optional(accounts[0], 1, true)).status, 200)
    assert.equal((await eligible(accounts[0])).data.courses.find(course => course.code === 'C2').alreadySelected, false)
    assert.equal((await optional(accounts[1], 1)).status, 201)
    removed = []

    schedule.courses = [assignment(0)]
    schedule.courses[0].lectureSlots = [id(60)]
    assert.equal((await request(accounts[0], [])).status, 200)
    assert.deepEqual(released, [id(60)])
    schedule.status = 'Processed'
    assert.equal((await request(accounts[0], [offerings[0]._id])).status, 409)
    assert.equal((await optional(accounts[0], 2)).status, 409)
    schedule.status = 'Draft'
    schedule.courses = []
    assert.equal((await optional(null, 2)).status, 401)
    assert.equal((await optional(accounts[2], 2)).status, 403)
    assert.equal((await optional(accounts[0], 2)).status, 409) // Mandatory courses first.
    assert.equal((await optional(accounts[0], 0)).status, 409)
    schedule.courses = [assignment(0), assignment(1)]
    assert.equal((await optional(accounts[0], 0, true)).status, 409) // Required courses are protected.
    approvals = []
    assert.equal((await optional(accounts[0], 2)).status, 409) // Request and settle before adding the unchecked course.
    approvals = [{ courses: [courses[2]._id], hours: 4 }]
    offerings[2].isPublished = false
    assert.equal((await optional(accounts[0], 2)).status, 409)
    offerings[2].isPublished = true
    unsettled = [{ courses: [{ course: courses[2]._id }], settlementStatus: 'AwaitingPaymentChoice' }]
    for (const user of accounts.slice(0, 2)) {
      const course = (await eligible(user)).data.courses.find(course => course.courseId === courses[2]._id)
      assert.match(course.settlementMessage, /Waiting for the student to choose/)
      assert.equal((await optional(user, 2)).status, 409)
    }
    unsettled = []
    assert.equal((await optional(accounts[1], 2)).status, 201)
    assert.equal(schedule.totalCreditHours, 32)
    assert.deepEqual(schedule.courses[2].tutorialSlots, [])
    assert.equal(schedule.extraHours.approvalStatus, 'Approved')
    assert.equal(actions.at(-1).action, 'DRAFT_SAVED')
    assert.equal((await optional(accounts[0], 2)).status, 409)
    schedule.courses[2].tutorialSlots = [id(61)]
    offerings[2].isPublished = false
    assert.equal((await optional(accounts[0], 2, true)).status, 200) // Stale selections remain removable.
    assert.equal(schedule.totalCreditHours, 28)
    assert.equal(schedule.extraHours.total, 0)
    assert.ok(released.includes(id(61)))
    assert.equal((await optional(accounts[0], 2, true)).status, 404)
    offerings[2].isPublished = true
    // Approved removals use the additional-course controls instead of mandatory selection.
    removed = [courses[1]._id]
    schedule.courses = [assignment(0)]
    assert.equal((await eligible(accounts[0])).data.missingMandatory, 0)
    assert.equal((await optional(accounts[0], 1)).status, 201)
    assert.equal((await request(accounts[0], [offerings[0]._id, offerings[1]._id])).status, 400)
    assert.equal((await request(accounts[1], [offerings[0]._id])).status, 200)
    assert.equal(schedule.courses.length, 2)
    assert.equal((await optional(accounts[1], 1, true)).status, 200)
    assert.deepEqual(schedule.courses.map(course => String(course.courseOffering)), [offerings[0]._id])
    removed = []
    assert.equal((await optional(accounts[0], 1)).status, 409)

    // The same Add/Remove endpoints must enforce Req 60 after a project is included.
    courses[0].creditHours = 4
    courses[1].creditHours = 4
    schedule.courses = [assignment(0), assignment(1)]
    schedule.bachelorProject = { season: 'Winter' }
    courses[2].courseType = 'core'
    assert.equal((await optional(accounts[0], 2)).status, 409) // A third core course.
    courses[2].courseType = 'huma'
    courses[2].name = 'Academic Writing'
    assert.equal((await optional(accounts[0], 2)).status, 409) // Not one of the permitted humanities.
    courses[2].name = 'German III'
    approvals = [{ courses: courses.slice(0, 3).map(course => course._id), hours: 12 }]
    assert.equal((await optional(accounts[0], 2)).status, 201)
    assert.deepEqual(schedule.extraHours, { total: 12, approvalStatus: 'Pending', paymentStatus: 'Awaiting Approval' })
    for (const name of ['Seminar', 'Project Management']) {
      const course = { ...courses[2], _id: id(31 + courses.length), courseCode: `H${courses.length}`, name }
      courses.push(course)
      offerings.push({ ...offerings[2], _id: id(40 + offerings.length), course })
    }
    approvals[0].courses.push(courses[3]._id, courses[4]._id)
    approvals[0].hours = 20
    assert.equal((await optional(accounts[1], 3)).status, 201)
    assert.equal(schedule.courses.length, 4)
    assert.equal((await optional(accounts[0], 4)).status, 409) // Four total, two humanities already saved.
    assert.equal((await optional(accounts[0], 0, true)).status, 409) // Project does not unlock mandatory courses.
    assert.equal((await optional(accounts[0], 2, true)).status, 200)
    assert.equal(schedule.extraHours.total, 12)
    assert.equal((await optional(accounts[0], 4)).status, 201)
    const projectList = await eligible(accounts[0])
    assert.equal(projectList.data.hasBachelorProject, true)
    assert.equal(projectList.data.selectedAllCourses.length, 4)
    assert.equal(projectList.data.selectedCourses.length, 2)
    student.gpa = 3.7
    assert.equal((await optional(accounts[0], 2)).status, 409)
    assert.equal((await optional(accounts[0], 4, true)).status, 200) // Reducing the draft remains possible.
    student.gpa = 2
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
    await new Promise(resolve => server.close(resolve))
  }
})
