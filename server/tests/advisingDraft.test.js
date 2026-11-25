const { test } = require('node:test')
const assert = require('node:assert/strict')
const jwt = require('jsonwebtoken')
const mongoose = require('mongoose')
const User = require('../models/User')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const WorkflowAction = require('../models/WorkflowAction')
const SchedulingPreference = require('../models/SchedulingPreference')
const app = require('../src/app')

test('Req 62 creates an open draft with optional preferences and preserves existing schedules', async t => {
  const id = number => String(number).padStart(24, '0')
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'draft-creation-test-secret'
  const accounts = [
    { _id: id(1), role: 'coordinator', isActive: true },
    { _id: id(2), role: 'ta', inAdvisingSystem: true, isActive: true },
    { _id: id(3), role: 'ta', inAdvisingSystem: false, isActive: true },
    { _id: id(4), role: 'administrator', isActive: true },
    { _id: id(5), role: 'student', isActive: true },
    { _id: id(6), role: 'dr', isActive: true },
  ]
  // Assigned to someone other than the signed-in advisor: assignment is not an access boundary.
  const student = { _id: id(10), advisor: id(99), role: 'student', studentType: 'Advising', isActive: true, curriculum: null }
  const term = { _id: id(20), season: 'Winter', academicYear: '2026-2027', isCurrent: true }
  let schedule = null
  let actions = []
  let preferences = null
  let failAction = false
  let latestAction = null
  const targets = [[User, 'findById'], [Student, 'findOne'], [Term, 'find'], [Term, 'findById'],
    [StudentSchedule, 'findOne'], [StudentSchedule, 'create'], [WorkflowAction, 'create'],
    [SchedulingPreference, 'findOne'], [mongoose, 'startSession'], [WorkflowAction, 'aggregate']]
  const originals = targets.map(([target, key]) => target[key])
  User.findById = userId => ({ select: async () => accounts.find(user => user._id === String(userId)) })
  Student.findOne = filter => {
    assert.equal(Object.hasOwn(filter, 'advisor'), false, 'Advisors must be able to manage students assigned to another advisor')
    return { lean: async () => filter._id === student._id && student.role === filter.role && filter.studentType.$in.includes(student.studentType) && student.isActive === filter.isActive ? student : null }
  }
  Term.find = () => ({ sort: () => ({ lean: async () => [term] }) })
  Term.findById = termId => ({ lean: async () => termId === term._id ? term : null })
  StudentSchedule.findOne = () => ({ lean: async () => schedule, session: async () => schedule })
  StudentSchedule.create = async rows => { schedule = { _id: id(30), ...rows[0], async save() { return this } }; return [schedule] }
  WorkflowAction.aggregate = async () => latestAction ? [{ _id: student._id, action: latestAction }] : []
  WorkflowAction.create = async rows => {
    if (failAction) throw new Error('Simulated workflow failure')
    actions.push(...rows)
    return rows
  }
  SchedulingPreference.findOne = async () => preferences
  mongoose.startSession = async () => ({ async withTransaction(work) {
    const previous = schedule
    const previousActions = [...actions]
    try { await work() } catch (error) { schedule = previous; actions = previousActions; throw error }
  }, async endSession() {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  async function request(user, method = 'GET', body, path = `/api/advising-drafts/${student._id}`) {
    const response = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return { status: response.status, data: await response.json() }
  }
  try {
    await t.test('only active Advisors and Coordinators can create drafts', async () => {
      assert.equal((await request(null)).status, 401)
      for (const user of accounts.slice(2)) assert.equal((await request(user, 'POST', { termId: term._id })).status, 403)
      accounts[0].isActive = false
      assert.equal((await request(accounts[0])).status, 401)
      accounts[0].isActive = true
    })
    await t.test('returns terms and an empty state before creation', async () => {
      const response = await request(accounts[0])
      assert.equal(response.status, 200)
      assert.equal(response.data.termId, term._id)
      assert.equal(response.data.schedule, null)
    })
    await t.test('creates without preferences, curriculum or bachelor eligibility', async () => {
      assert.equal((await request(accounts[1], 'GET', undefined, `/api/preferences/${student._id}`)).data.preferences, null)
      const response = await request(accounts[1], 'POST', { termId: term._id, status: 'Processed', courses: ['untrusted'] })
      assert.equal(response.status, 201)
      assert.equal(schedule.status, 'Draft')
      assert.deepEqual(schedule.courses, [])
      assert.equal(schedule.totalCreditHours, 0)
      assert.equal(schedule.bachelorProject, undefined)
      assert.equal(actions[0].action, 'DRAFT_SAVED')
      assert.equal(actions[0].term, term._id)
    })
    await t.test('repeated creation preserves courses and does not duplicate workflow actions', async () => {
      schedule.courses = [{ courseOffering: id(40), creditHours: 6 }]
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 200)
      assert.equal(schedule.courses.length, 1)
      assert.equal(actions.length, 1)
      assert.equal((await request(accounts[0])).data.schedule.courses.length, 1)
      schedule.status = 'Processed'
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 409)
      assert.equal(schedule.status, 'Processed')
      schedule = null
    })
    await t.test('submitted preferences stay available and unchanged while creating', async () => {
      preferences = { preferredDays: ['Monday'], priorityOrder: ['preferredDays'], updatedAt: '2026-11-01T10:00:00Z', note: 'Prefer mornings' }
      const response = await request(accounts[0], 'GET', undefined, `/api/preferences/${student._id}`)
      assert.deepEqual(response.data.preferences, preferences)
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 201)
      assert.deepEqual(preferences.priorityOrder, ['preferredDays'])
      schedule = null
    })
    await t.test('invalid terms, Normal students and inactive students are rejected', async () => {
      assert.equal((await request(accounts[0], 'POST', { termId: 'invalid' })).status, 400)
      assert.equal((await request(accounts[0], 'POST', { termId: id(99) })).status, 404)
      assert.equal((await request(accounts[0], 'GET', undefined, `/api/advising-drafts/${student._id}?termId=invalid`)).status, 400)
      student.studentType = 'Normal'
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 409)
      student.studentType = 'Advising'
      student.isActive = false
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 404)
      student.isActive = true
    })
    await t.test('Req 74 saves an incomplete draft and reloads its courses without requiring groups or times', async () => {
      assert.equal((await request(accounts[0], 'PUT', { termId: term._id })).status, 404)
      assert.equal((await request(accounts[0], 'PUT', { termId: 'invalid' })).status, 400)
      assert.equal((await request(accounts[0], 'PUT', { termId: id(99) })).status, 404)
      for (const user of accounts.slice(2)) assert.equal((await request(user, 'PUT', { termId: term._id })).status, 403)
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 201)
      schedule.courses = [{ courseOffering: id(40), creditHours: 6, lectureSlots: [], tutorialSlots: [], labSlots: [] }]
      schedule.totalCreditHours = 6
      const coursesBefore = structuredClone(schedule.courses)
      const response = await request(accounts[1], 'PUT', { termId: term._id, status: 'Processed', courses: [] })
      assert.equal(response.status, 200)
      assert.equal(response.data.schedule.status, 'Draft')
      assert.deepEqual(response.data.schedule.courses, coursesBefore)
      assert.ok(response.data.schedule.updatedAt)
      assert.equal(actions.at(-1).action, 'DRAFT_SAVED')
      student.currentSemester = 7
      student.gpa = 2
      const reloaded = await request(accounts[0])
      assert.equal(reloaded.data.canEdit, true)
      assert.equal(reloaded.data.creditHourAllowance.allowedHours, 28)
      assert.deepEqual(reloaded.data.schedule.courses, coursesBefore)
      latestAction = 'SENT_FOR_REVIEW'
      const locked = await request(accounts[0])
      assert.equal(locked.data.canEdit, false)
      assert.equal(locked.data.schedule.status, 'Draft')
      assert.equal(locked.data.scheduleStatus, 'Ready for Student Review')
      assert.equal((await request(accounts[0], 'PUT', { termId: term._id })).status, 409)
      latestAction = 'REOPENED'
      assert.equal((await request(accounts[0], 'PUT', { termId: term._id })).status, 200)
      assert.equal((await request(accounts[0])).data.canEdit, true)
      schedule.status = 'Processed'
      assert.equal((await request(accounts[0], 'PUT', { termId: term._id })).status, 409)
      latestAction = null
      schedule = null
    })
    await t.test('a workflow failure rolls back draft creation', async () => {
      failAction = true
      assert.equal((await request(accounts[0], 'POST', { termId: term._id })).status, 500)
      assert.equal(schedule, null)
    })
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
    await new Promise(resolve => server.close(resolve))
  }
})
