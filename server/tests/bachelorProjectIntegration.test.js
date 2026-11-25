const { test } = require('node:test')
const assert = require('node:assert/strict')
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const User = require('../models/User')
const Student = require('../models/Student')
const Course = require('../models/Course')
const Curriculum = require('../models/Curriculum')
const CourseResult = require('../models/CourseResult')
const CourseOffering = require('../models/CourseOffering')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const WorkflowAction = require('../models/WorkflowAction')
const app = require('../src/app')
const mandatorySelectionService = require('../services/mandatorySelectionService')

test('Req 60 saves and reloads a project draft, enforces roles, and rejects invalid requests', async () => {
  const id = number => String(number).padStart(24, '0')
  const originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'bachelor-project-test-secret'
  const student = { _id: id(1), studentType: 'Advising', isActive: true, currentSemester: 8, major: 'CS', gpa: 2, curriculum: id(2) }
  const accounts = [
    { _id: id(3), role: 'coordinator', isActive: true },
    { _id: id(4), role: 'ta', isActive: true, inAdvisingSystem: true },
    { _id: id(5), role: 'administrator', isActive: true },
    { _id: id(6), role: 'student', isActive: true },
    { _id: id(7), role: 'ta', isActive: true, inAdvisingSystem: false },
  ]
  const rpw = { _id: id(10), name: 'Research Paper Writing', courseCode: 'RPW 401', recommendedSemester: 4 }
  const core = { _id: id(11), name: 'Databases', courseCode: 'CSEN 501', recommendedSemester: 5, courseType: 'core', creditHours: 6, prerequisites: [], offeringSeason: ['Winter'] }
  const curriculum = { requirements: [rpw, core].map(course => ({ courseIds: [course._id], requiredCount: 1 })) }
  const results = [
    { course: rpw._id, outcome: 'passed', countsTowardCompletion: true },
    { course: core._id, outcome: 'failed', countsTowardCompletion: false },
  ]
  const terms = [
    { _id: id(20), season: 'Winter', academicYear: '2026-2027', isCurrent: true, termStart: '2026-09-01' },
    { _id: id(21), season: 'Spring', academicYear: '2026-2027', termStart: '2027-02-01' },
    { _id: id(22), season: 'Summer Round 1', academicYear: '2026-2027' },
  ]
  const offering = { _id: id(30), term: terms[0]._id, course: core, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 8 }] }
  let saved = null
  let history = []
  let action = null
  const targets = [[User, 'findById'], [Student, 'findOne'], [Student, 'findById'], [Curriculum, 'findById'],
    [Course, 'find'], [CourseResult, 'find'], [CourseOffering, 'find'], [StudentSchedule, 'findOne'],
    [StudentSchedule, 'create'], [StudentSchedule, 'find'], [Student, 'updateOne'], [Term, 'find'], [Term, 'findById'], [WorkflowAction, 'aggregate'],
    [WorkflowAction, 'create'], [mongoose, 'startSession'], [mandatorySelectionService, 'loadMandatorySelection']]
  const originals = targets.map(([target, key]) => target[key])
  User.findById = userId => ({ select: async () => accounts.find(user => user._id === String(userId)) })
  Student.findOne = filter => ({ lean: async () => String(filter._id) === student._id ? student : null })
  Curriculum.findById = () => ({ lean: async () => curriculum })
  Course.find = () => ({ lean: async () => [rpw, core] })
  CourseResult.find = filter => ({ lean: async () => filter.countsTowardCompletion ? results.filter(row => row.countsTowardCompletion) : results })
  CourseOffering.find = filter => ({ populate: () => ({ lean: async () => {
    if (String(filter.term) !== String(offering.term) || !offering.isPublished) return []
    if (filter._id && !filter._id.$in.includes(offering._id)) return []
    return [offering]
  } }) })
  StudentSchedule.findOne = filter => {
    const found = saved && String(filter.term) === String(saved.term) ? saved : null
    return { lean: async () => found, session: async () => found }
  }
  StudentSchedule.find = filter => {
    const query = { populate: () => query, session: () => query, lean: async () => history.filter(row => !filter['bachelorProject.season'] || row.bachelorProject?.season).map(row => ({ ...row, term: terms.find(term => term._id === row.term) })) }
    return query
  }
  Student.updateOne = async (_filter, update, options) => {
    if (update.$inc) assert.equal(update.$inc.__v, 1)
    if (update.$set) student.bachelorSemester = update.$set.bachelorSemester
    assert.ok(options.session)
    return { matchedCount: 1 }
  }
  StudentSchedule.create = async rows => {
    saved = { ...rows[0], _id: id(40), set(values) { Object.assign(this, values) }, async save() { return this } }
    history.push(saved)
    return [saved]
  }
  Term.find = () => ({ sort: () => ({ lean: async () => terms.filter(term => term.season !== 'Summer Round 1') }) })
  Term.findById = termId => ({ lean: async () => terms.find(term => term._id === String(termId)) })
  WorkflowAction.aggregate = async () => action ? [{ _id: student._id, action }] : []
  WorkflowAction.create = async rows => { action = rows[0].action; return rows }
  mongoose.startSession = async () => ({ async withTransaction(work) { await work() }, async endSession() {} })
  mandatorySelectionService.loadMandatorySelection = async () => ({
    mandatory: student.studentType === 'Normal' ? [] : [{ id: core._id, offeringId: offering._id, unavailableReason: null }],
    offerings: [offering], completed: new Set([rpw._id]),
    allowance: { allowedHours: 28, increaseAllowed: student.gpa < 3.7 }, approvals: [],
  })

  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/bachelor-projects/${student._id}`
  const request = (user, body, query = '') => fetch(base + query, {
    method: body ? 'PUT' : 'GET',
    headers: { ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const body = { termId: terms[0]._id, offeringIds: [offering._id] }
  try {
    assert.equal((await request(null)).status, 401)
    for (const user of accounts.slice(2)) assert.equal((await request(user, body)).status, 403)
    assert.equal((await request(accounts[0])).status, 200)
    for (const semester of [7, 11]) {
      student.currentSemester = semester
      const blocked = await request(accounts[1], body)
      assert.equal(blocked.status, 409)
      assert.match((await blocked.json()).message, /semesters 8, 9 or 10/)
    }
    for (const semester of [8, 9, 10]) {
      student.currentSemester = semester
      const view = await (await request(accounts[0])).json()
      assert.equal(view.eligibility.eligible, true)
    }
    student.currentSemester = 8
    let response = await request(accounts[1], body)
    assert.equal(response.status, 200)
    assert.equal(saved.bachelorProject.season, 'Winter')
    assert.equal(saved.status, 'Draft')
    assert.deepEqual(saved.extraHours, { total: 6, approvalStatus: 'Pending', paymentStatus: 'Awaiting Approval' })
    assert.equal(action, 'DRAFT_SAVED')
    const removal = await request(accounts[0], { ...body, offeringIds: [] })
    assert.equal(removal.status, 409)
    assert.match((await removal.json()).message, /Required courses cannot be removed/)
    assert.equal(saved.courses.length, 1)
    const reloaded = await (await request(accounts[0])).json()
    assert.equal(reloaded.schedule.bachelorProject.season, 'Winter')
    assert.equal(reloaded.scheduleStatus, 'Draft')
    offering.eligibleGroups = []
    const unavailable = await (await request(accounts[0])).json()
    assert.match(unavailable.offerings[0].unavailableReason, /major and semester/)
    offering.eligibleGroups = [{ major: 'CS', semester: 8 }]
    saved.extraHours = { total: 6, approvalStatus: 'Approved', paymentStatus: 'Paid' }
    assert.equal((await request(accounts[0], body)).status, 200)
    assert.equal(saved.extraHours.approvalStatus, 'Approved')
    assert.equal(saved.extraHours.paymentStatus, 'Paid')

    response = await request(accounts[0], { termId: terms[1]._id, offeringIds: [], outcome: 'failed' })
    assert.equal(response.status, 409)
    assert.match((await response.json()).message, /already scheduled in Winter/)
    const springView = await (await request(accounts[0], undefined, `?termId=${terms[1]._id}`)).json()
    assert.match(springView.projectRestriction, /already scheduled in Winter/)
    assert.equal(saved.bachelorProject.outcome, 'pending')
    saved.bachelorProject.outcome = 'passed'
    assert.equal((await request(accounts[0], { termId: terms[1]._id, offeringIds: [] })).status, 409)
    saved.bachelorProject.outcome = 'failed'
    response = await request(accounts[0], { termId: terms[1]._id, offeringIds: [] })
    assert.equal(response.status, 200)
    assert.equal(saved.bachelorProject.season, 'Spring')
    assert.equal(saved.extraHours.approvalStatus, 'Not Required')
    assert.equal(saved.bachelorProject.outcome, 'pending')
    assert.equal(history.length, 2)
    assert.equal(history[0].bachelorProject.outcome, 'failed') // Keep the failed attempt as history.
    assert.equal((await request(accounts[0], body)).status, 409)
    saved = null
    history = []
    assert.equal((await request(accounts[0], { ...body, termId: terms[2]._id })).status, 400)
    assert.equal((await request(accounts[0], { ...body, offeringIds: [offering._id, offering._id] })).status, 400)
    assert.equal((await request(accounts[0], undefined, '?termId=invalid')).status, 400)

    offering.isPublished = false
    assert.equal((await request(accounts[0], body)).status, 400)
    offering.isPublished = true
    core.prerequisites = [id(99)]
    assert.equal((await request(accounts[0], body)).status, 400)
    core.prerequisites = []
    student.gpa = 3.7
    assert.equal((await request(accounts[0], body)).status, 409)
    student.gpa = 2
    results[0].countsTowardCompletion = false
    assert.equal((await request(accounts[0], body)).status, 409)
    results[0].countsTowardCompletion = true
    action = 'SENT_FOR_REVIEW'
    assert.equal((await request(accounts[0], body)).status, 409)
    action = 'DRAFT_SAVED'
    await request(accounts[0], body)
    saved.status = 'Processed'
    assert.equal((await request(accounts[0], body)).status, 409)

    // Normal bachelor students use the same eligibility and project limits without advising mandatory priority.
    saved = null
    history = []
    action = null
    student.studentType = 'Normal'
    const draftBase = base.replace('/bachelor-projects/', '/advising-drafts/')
    async function normalDraft(path = '', method = 'GET', payload, user = accounts[0]) {
      return fetch(draftBase + path + (method === 'GET' ? `?termId=${terms[0]._id}` : ''), {
        method, headers: { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      })
    }
    for (const semester of [7, 9, 11]) {
      student.currentSemester = semester
      assert.equal((await normalDraft('', 'POST', { termId: terms[0]._id })).status, 409)
      const blocked = await request(accounts[0], body)
      assert.equal(blocked.status, 409)
      assert.match((await blocked.json()).message, /semester 8 or 10/)
    }
    student.currentSemester = 8
    async function chooseProjectSemester(projectSemester) {
      return fetch(base + '/semester-plan', {
        method: 'PUT', headers: { Authorization: `Bearer ${jwt.sign({ id: accounts[0]._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectSemester }),
      })
    }
    assert.equal((await chooseProjectSemester(9)).status, 400)
    assert.equal((await chooseProjectSemester(10)).status, 200)
    assert.equal(student.bachelorSemester, 10)
    const deferredView = await (await request(accounts[0])).json()
    assert.equal(deferredView.normalPlan.curriculumSemester, 10)
    assert.equal(deferredView.eligibility.eligible, false)
    assert.equal(deferredView.canBuildSchedule, true)
    assert.equal((await request(accounts[0], body)).status, 409)
    core.recommendedSemester = 10
    core.courseType = 'elective'
    offering.eligibleGroups = [{ major: 'CS', semester: 10 }]
    const exchangedCourses = await (await normalDraft('/eligible-courses')).json()
    assert.equal(exchangedCourses.courses[0].offeringId, offering._id)
    assert.equal(exchangedCourses.courses[0].courseType, 'elective')
    assert.equal((await chooseProjectSemester(8)).status, 200)
    core.recommendedSemester = 5
    core.courseType = 'core'
    offering.eligibleGroups = [{ major: 'CS', semester: 8 }]
    assert.equal((await normalDraft('', 'POST', { termId: terms[2]._id })).status, 400)
    assert.equal((await normalDraft('', 'POST', { termId: terms[0]._id }, accounts[3])).status, 403)
    assert.equal((await normalDraft('', 'POST', { termId: terms[0]._id })).status, 201)
    const normalView = await (await normalDraft()).json()
    assert.equal(normalView.studentType, 'Normal')
    assert.equal(normalView.canEdit, true)
    assert.equal((await normalDraft('/courses', 'POST', { termId: terms[0]._id, offeringId: offering._id })).status, 201)
    const blockedPlanChange = await chooseProjectSemester(10)
    assert.equal(blockedPlanChange.status, 409)
    const blockedPlanMessage = (await blockedPlanChange.json()).message
    assert.match(blockedPlanMessage, /Cannot switch to semester 10/)
    assert.match(blockedPlanMessage, /Remove those courses from the drafts first/)
    assert.match(blockedPlanMessage, /still semester 8/)
    assert.equal((await request(accounts[1], body)).status, 200)
    assert.equal(saved.bachelorProject.season, 'Winter')
    assert.equal(saved.extraHours.total, 6)
    assert.equal((await normalDraft(`/courses/${offering._id}`, 'DELETE', { termId: terms[0]._id })).status, 200)
    assert.equal(saved.courses.length, 0)
    assert.equal((await normalDraft('/courses', 'POST', { termId: terms[0]._id, offeringId: offering._id })).status, 201)
    assert.equal((await request(accounts[0], { termId: terms[1]._id, offeringIds: [] })).status, 409)
    saved.bachelorProject = undefined
    saved.status = 'Processed'
    assert.equal((await normalDraft('', 'POST', { termId: terms[0]._id })).status, 200)
    assert.equal(saved.status, 'Draft')
    assert.equal(saved.courses.length, 1) // Starting a draft preserves an assigned schedule's courses.
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
    if (originalSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = originalSecret
    await new Promise(resolve => server.close(resolve))
  }
})
