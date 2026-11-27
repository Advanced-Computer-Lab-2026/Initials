const notifications = require('../services/notificationDispatcher')
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const Term = require('../models/Term')
const SlotChangeRequest = require('../models/SlotChangeRequest')
const validator = require('../services/advisingScheduleValidation')
const app = require('../src/app')

test('Req 79–82 enforce roles, validate fresh state, process only shared/resolved schedules, and reopen atomically with a reason', async () => {
  const id = n => String(n).padStart(24, '0')
  const secret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'advising-workflow-tests'
  const users = [
    { _id: id(1), role: 'coordinator', isActive: true, fullName: 'Coordinator', email: 'coordinator@guc.edu.eg' },
    { _id: id(2), role: 'ta', inAdvisingSystem: true, isActive: true, fullName: 'Other Advisor', email: 'advisor@guc.edu.eg' },
    { _id: id(3), role: 'ta', inAdvisingSystem: false, isActive: true },
    { _id: id(4), role: 'student', studentType: 'Advising', isActive: true },
    { _id: id(5), role: 'administrator', isActive: true },
  ]
  const student = { _id: id(10), role: 'student', studentType: 'Advising', isActive: true, advisor: id(99) }
  const term = { _id: id(20), season: 'Winter' }
  const schedule = { _id: id(30), student: student._id, term: term._id, status: 'Draft', courses: [], updatedAt: new Date('2026-11-10T10:00:00Z'), async save({ session }) { assert.ok(session); this.updatedAt = new Date(this.updatedAt.getTime() + 1000); return this } }
  let actions = [], failAudit = false, checkedInTransaction = false, cancellations = 0
  let validation = { issues: [], valid: true, processable: true }
  const targets = [[User, 'findById'], [Student, 'findOne'], [StudentSchedule, 'findOne'], [Term, 'findById'], [WorkflowAction, 'create'], [Student, 'findById'], [WorkflowAction, 'findOne'], [WorkflowAction, 'countDocuments'], [mongoose, 'startSession'], [validator, 'validateAdvisingSchedule'], [SlotChangeRequest, 'updateMany']]
  const originals = targets.map(([model, key]) => model[key])
  const query = value => ({ session() { return this }, lean: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject) } })
  User.findById = value => ({ select: async () => users.find(user => user._id === String(value)) })
  Student.findOne = filter => {
    assert.equal(Object.hasOwn(filter, 'advisor'), false)
    return query(student.studentType === filter.studentType && student.isActive && String(filter._id) === student._id ? student : null)
  }
  StudentSchedule.findOne = filter => query(String(filter.term) === term._id ? schedule : null)
  Term.findById = value => query(String(value) === term._id ? term : null)
  validator.validateAdvisingSchedule = async (_student, _term, _schedule, options) => { if (options?.session) checkedInTransaction = true; return structuredClone(validation) }
  Student.findById = () => ({ select: () => query(student) })
  WorkflowAction.findOne = () => ({ sort: () => query(actions.filter(row => ['PROCESSED', 'REOPENED'].includes(row.action)).at(-1)) })
  WorkflowAction.countDocuments = () => query(actions.filter(row => row.action === 'PROCESSED').length)
  WorkflowAction.create = async (rows, options) => { assert.ok(options.session); if (failAudit) throw Error('Audit failure'); actions.push(...rows); return rows.map(row => ({ toObject: () => row })) }
  SlotChangeRequest.updateMany = async (filter, update, options) => {
    assert.equal(filter.student, student._id)
    assert.equal(filter.term, term._id)
    assert.equal(update.$set.status, 'Cancelled')
    assert.ok(update.$set.resolutionReason)
    assert.ok(options.session)
    cancellations++
  }
  mongoose.startSession = async () => ({ async withTransaction(work) {
    const before = JSON.parse(JSON.stringify(schedule)), oldActions = [...actions], oldCancellations = cancellations
    try { await work() } catch (error) {
      for (const key of Object.keys(schedule)) if (typeof schedule[key] !== 'function') delete schedule[key]
      Object.assign(schedule, before, { updatedAt: new Date(before.updatedAt) }); actions = oldActions; cancellations = oldCancellations
      throw error
    }
  }, async endSession() {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  async function request(action = 'validation', user = users[0], body = {}, method = action === 'validation' ? 'GET' : 'POST') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/advising-drafts/${student._id}/${action}${method === 'GET' ? `?termId=${body.termId || term._id}` : ''}`, {
      method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) },
      ...(method === 'GET' ? {} : { body: JSON.stringify({ termId: term._id, ...body }) }),
    })
    return { status: response.status, body: await response.json() }
  }
  try {
    assert.equal((await request('validation', null)).status, 401)
    for (const user of users.slice(2)) assert.equal((await request('ready', user)).status, 403)
    assert.equal((await request('validation', users[1])).status, 200)
    assert.equal((await request('validation', users[0], { termId: 'invalid' })).status, 400)
    assert.equal((await request('validation', users[0], { termId: id(99) })).status, 404)
    assert.equal((await request('process')).status, 409) // A valid but unshared Draft cannot be processed.
    validation = { issues: [{ code: 'MISSING_SLOT', blocksReady: true }], valid: false, processable: false }
    let response = await request('ready')
    assert.equal(response.status, 409)
    assert.equal(response.body.validation.issues.length, 1)
    assert.equal(schedule.status, 'Draft')
    validation = { issues: [], valid: true, processable: true }
    failAudit = true
    assert.equal((await request('ready')).status, 500)
    assert.equal(schedule.status, 'Draft')
    assert.equal(actions.length, 0)
    failAudit = false
    assert.equal((await request('ready', users[1])).status, 200)
    assert.equal(checkedInTransaction, true)
    assert.equal(schedule.status, 'Ready for Student Review')
    assert.equal(schedule.scheduleType, 'Advising')
    assert.equal(actions.at(-1).action, 'SENT_FOR_REVIEW')
    assert.equal((await request('ready')).status, 409) // Repeated clicks do not create another audit entry.
    validation = { issues: [{ code: 'MISSING_SLOT', blocksReady: true }], valid: false, processable: false }
    assert.equal((await request()).body.canReturnToDraft, true)
    assert.equal((await request('return-to-draft', users[1], { reason: '  ' })).status, 400)
    failAudit = true
    assert.equal((await request('return-to-draft', users[1], { reason: 'Correct missing sessions' })).status, 500)
    assert.equal(schedule.status, 'Ready for Student Review')
    assert.equal(cancellations, 0)
    failAudit = false
    assert.equal((await request('return-to-draft', users[1], { reason: 'Correct missing sessions' })).status, 200)
    assert.equal(schedule.status, 'Draft')
    assert.equal(schedule.readyAt, undefined)
    assert.equal(cancellations, 1)
    assert.equal(actions.at(-1).action, 'REVIEW_WITHDRAWN')
    assert.equal(actions.at(-1).reason, 'Correct missing sessions')
    assert.equal((await request('ready')).status, 409) // Fixing issues is still required before sharing again.
    validation = { issues: [], valid: true, processable: true }
    assert.equal((await request('ready')).status, 200)
    for (const code of ['PENDING_SLOT_REQUESTS', 'PENDING_APPROVALS', 'PAYMENT_CHOICE']) {
      validation = { issues: [{ code, blocksReady: false }], valid: true, processable: false }
      assert.equal((await request('process')).status, 409)
      assert.equal(schedule.status, 'Ready for Student Review')
    }
    validation = { issues: [], valid: true, processable: true }
    assert.equal((await request('process', users[0], { expectedUpdatedAt: '2020-01-01' })).status, 409)
    assert.equal((await request('process')).status, 200)
    assert.equal(schedule.status, 'Processed')
    assert.ok(schedule.processedAt)
    assert.equal((await request('return-to-draft', users[1], { reason: 'Use the processed reopening action' })).status, 409)
    assert.equal(actions.at(-1).action, 'PROCESSED')
    for (const reason of ['', '   ', 12, 'x'.repeat(2001)]) assert.equal((await request('reopen', users[1], { reason })).status, 400)
    failAudit = true
    assert.equal((await request('reopen', users[1], { reason: 'Fix a session' })).status, 500)
    assert.equal(schedule.status, 'Processed')
    failAudit = false
    assert.equal((await request('reopen', users[1], { reason: '  Fix a session  ' })).status, 200)
    assert.equal(schedule.status, 'Draft')
    assert.equal(schedule.readyAt, undefined)
    assert.equal(schedule.processedAt, undefined)
    assert.equal(actions.at(-1).reason, 'Fix a session')
    assert.equal(actions.at(-1).action, 'REOPENED')
    assert.equal(actions.at(-1).scheduleVersion, 1)
    assert.equal(actions.at(-1).reopeningReason, 'Fix a session')
    assert.equal(actions.at(-1).performedBy.email, users[1].email)
    student.studentType = 'Normal'
    assert.equal((await request('ready')).status, 404)
  } finally {
    targets.forEach(([model, key], index) => { model[key] = originals[index] })
    if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret
    await new Promise(resolve => server.close(resolve))
  }
})
