const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const SlotChangeRequest = require('../models/SlotChangeRequest')
const CourseOffering = require('../models/CourseOffering')
const WorkflowAction = require('../models/WorkflowAction')
const Term = require('../models/Term')
const { Slot } = require('../models/Slot')
const validator = require('../services/advisingScheduleValidation')
const app = require('../src/app')

test('Req 48: authorized decisions revalidate exact replacement, preserve review state and exchange seats atomically', async t => {
  const id = n => String(n).padStart(24, '0')
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'slot-decisions-test'
  const users = [
    { _id: id(1), role: 'coordinator', isActive: true, fullName: 'Coordinator' },
    { _id: id(2), role: 'ta', inAdvisingSystem: true, isActive: true, fullName: 'Unassigned Advisor' },
    { _id: id(3), role: 'ta', inAdvisingSystem: false, isActive: true },
    { _id: id(4), role: 'student', isActive: true }, { _id: id(5), role: 'administrator', isActive: true },
  ]
  const students = [10, 11].map(n => ({ _id: id(n), role: 'student', studentType: 'Advising', isActive: true, advisor: id(99) }))
  const term = { _id: id(20), season: 'Winter' }
  const slots = [
    { _id: id(50), type: 'lecture', day: 'Monday', startTime: '09:00', endTime: '11:00', assignedCount: 1, capacity: 10 },
    { _id: id(56), type: 'lecture', day: 'Monday', startTime: '09:00', endTime: '11:00', assignedCount: 1, capacity: 10 },
    { _id: id(51), type: 'lecture', day: 'Thursday', startTime: '09:00', endTime: '11:00', assignedCount: 0, capacity: 1 },
    { _id: id(52), type: 'tutorial', day: 'Tuesday', startTime: '09:00', endTime: '11:00', assignedCount: 2, capacity: 10 },
    { _id: id(53), type: 'lab', day: 'Wednesday', startTime: '09:00', endTime: '11:00', assignedCount: 2, capacity: 10 },
    { _id: id(54), type: 'lecture', day: 'Tuesday', startTime: '10:00', endTime: '12:00', assignedCount: 0, capacity: 10 },
    { _id: id(57), type: 'lecture', day: 'Monday', startTime: '10:00', endTime: '12:00', assignedCount: 0, capacity: 10 },
    { _id: id(58), type: 'tutorial', day: 'Tuesday', startTime: '12:00', endTime: '14:00', assignedCount: 0, capacity: 10 },
    { _id: id(59), type: 'lecture', day: 'Thursday', startTime: '12:00', endTime: '14:00', assignedCount: 1, capacity: 1 },
  ].map(slot => ({ ...slot, groupNumber: 1, room: 'C1.01' }))
  const offering = { _id: id(40), term: term._id, isPublished: true, slots, course: { _id: id(30), courseCode: 'CSEN 501', name: 'Databases' } }
  let schedules, requests, actions, failAudit, valid, savedStatuses
  function reset() {
    savedStatuses = []
    schedules = students.map((student, i) => ({ _id: id(70 + i), student: student._id, term: term._id, status: 'Ready for Student Review', courses: [{ courseOffering: offering._id, creditHours: 4, lectureSlots: [id(i ? 56 : 50)], tutorialSlots: [id(52)], labSlots: [id(53)] }], async save(options) { assert.ok(options.session); savedStatuses.push(this.status); return this } }))
    requests = students.map((student, i) => ({ _id: id(80 + i), student: student._id, term: term._id, schedule: schedules[i]._id, courseOffering: offering._id, originalSlot: id(i ? 56 : 50), replacementSlot: id(51), status: 'Pending', async save(options) { assert.ok(options.session); return this } }))
    requests.push({ ...requests[0], _id: id(82), originalSlot: id(52), replacementSlot: id(58) })
    slots.forEach(slot => { slot.assignedCount = [id(50), id(56), id(59)].includes(slot._id) ? 1 : [id(52), id(53)].includes(slot._id) ? 2 : 0 })
    offering.isPublished = true
    actions = []; failAudit = false; valid = true
  }
  reset()
  const targets = [[User, 'findById'], [Student, 'findOne'], [StudentSchedule, 'findOne'], [SlotChangeRequest, 'findOne'], [SlotChangeRequest, 'find'], [SlotChangeRequest, 'countDocuments'], [CourseOffering, 'findOne'], [Term, 'findById'], [Slot, 'find'], [Slot, 'updateOne'], [WorkflowAction, 'create'], [mongoose, 'startSession'], [validator, 'validateAdvisingSchedule']]
  const originals = targets.map(([target, key]) => target[key])
  const query = value => ({ session() { return this }, populate() { return this }, sort() { return this }, lean: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject) } })
  User.findById = value => ({ select: async () => users.find(user => user._id === String(value)) })
  Student.findOne = filter => { assert.equal(Object.hasOwn(filter, 'advisor'), false); return query(students.find(student => student._id === String(filter._id))) }
  StudentSchedule.findOne = filter => query(schedules.find(schedule => schedule._id === String(filter._id) && schedule.student === String(filter.student) && schedule.term === String(filter.term)))
  SlotChangeRequest.findOne = filter => query(requests.find(request => request._id === String(filter._id) && request.student === String(filter.student) && request.term === String(filter.term)))
  SlotChangeRequest.find = filter => query(requests.filter(request => request.student === String(filter.student) && request.term === String(filter.term)))
  SlotChangeRequest.countDocuments = filter => query(requests.filter(request => request.student === String(filter.student) && request.term === String(filter.term) && request.status === 'Pending').length)
  CourseOffering.findOne = filter => query(offering.isPublished && String(filter._id) === offering._id && String(filter.term) === term._id ? offering : null)
  Term.findById = () => query(term)
  Slot.find = filter => query(slots.filter(slot => filter._id.$in.includes(slot._id)))
  Slot.updateOne = async (filter, update, options) => {
    assert.ok(options.session)
    const slot = slots.find(row => row._id === String(filter._id))
    if (update.$inc.assignedCount === 1) {
      assert.deepEqual(filter.$expr, { $lt: ['$assignedCount', '$capacity'] })
      if (!slot || slot.assignedCount >= slot.capacity) return { modifiedCount: 0 }
    } else {
      assert.deepEqual(filter.assignedCount, { $gt: 0 })
      if (!slot || slot.assignedCount < 1) return { modifiedCount: 0 }
    }
    slot.assignedCount += update.$inc.assignedCount
    return { modifiedCount: 1 }
  }
  validator.validateAdvisingSchedule = async (_student, _term, _schedule, options) => { assert.ok(options.session); return { valid, issues: valid ? [] : [{ code: 'MISSING_SLOT' }] } }
  WorkflowAction.create = async (rows, options) => { assert.ok(options.session); if (failAudit === true || (failAudit === 'ready' && rows.some(row => row.action === 'SENT_FOR_REVIEW'))) throw Error('Decision audit failed'); actions.push(...rows); return rows }
  let queue = Promise.resolve()
  const plain = record => Object.fromEntries(Object.entries(record).filter(([, value]) => typeof value !== 'function'))
  mongoose.startSession = async () => ({ async withTransaction(work) {
    const previous = queue
    let release
    queue = new Promise(resolve => { release = resolve })
    await previous
    const oldSchedules = structuredClone(schedules.map(plain)), oldRequests = structuredClone(requests.map(plain)), counts = slots.map(slot => slot.assignedCount), length = actions.length
    try { await work() } catch (error) {
      for (const [records, snapshots] of [[schedules, oldSchedules], [requests, oldRequests]]) records.forEach((record, i) => { for (const key of Object.keys(record)) if (typeof record[key] !== 'function') delete record[key]; Object.assign(record, snapshots[i]) })
      slots.forEach((slot, i) => { slot.assignedCount = counts[i] }); actions.length = length
      throw error
    } finally { release() }
  }, async endSession() {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  async function call({ user = users[1], student = students[0], requestId = id(80), method = 'POST', body = { decision: 'approve', replacementSlotId: id(51) }, suffix = 'decision' } = {}) {
    const path = `/api/advising-drafts/${student._id}/slot-requests${method === 'GET' && suffix === '' ? '' : `/${requestId}/${suffix}`}`
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}${method === 'GET' ? `?termId=${term._id}` : ''}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify({ termId: term._id, ...body }) }) })
    return { status: response.status, body: await response.json() }
  }
  try {
    await t.test('only active advisors and coordinators can decide requests for any advising student', async () => {
      assert.equal((await call({ user: null })).status, 401)
      for (const user of users.slice(2)) assert.equal((await call({ user })).status, 403)
      assert.equal((await call({ method: 'GET', suffix: '' })).body.requests.length, 2)
      assert.equal((await call({ requestId: id(81) })).status, 404)
      assert.equal((await call({ requestId: 'invalid' })).status, 400)
    })
    await t.test('approval selects an exact alternative, including one overlapping only the original; remaining requests stay pending', async () => {
      reset()
      assert.equal((await call({ body: { decision: 'approve', replacementSlotId: id(57), responseNote: '  Better time  ' } })).status, 200)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [id(57)])
      assert.equal(schedules[0].status, 'Ready for Student Review')
      assert.deepEqual(savedStatuses, ['Draft', 'Ready for Student Review'])
      assert.ok(schedules[0].readyAt instanceof Date)
      assert.equal(actions[0].action, 'REVIEW_WITHDRAWN')
      assert.equal(actions[0].reason, 'Slot changed')
      assert.deepEqual(actions.slice(0, 3).map(row => row.action), ['REVIEW_WITHDRAWN', 'SLOT_CHANGE_APPROVED', 'SENT_FOR_REVIEW'])
      assert.equal(requests[0].replacementSlot, id(51))
      assert.equal(requests[0].approvedSlot, id(57))
      assert.equal(requests[0].responseNote, 'Better time')
      assert.equal(requests[0].decidedBy.user, users[1]._id)
      assert.equal(slots.find(slot => slot._id === id(50)).assignedCount, 0)
      assert.equal(slots.find(slot => slot._id === id(57)).assignedCount, 1)
      assert.equal(actions[0].replacementSlot, id(57))
      assert.equal(actions.at(-1).action, 'SLOT_CHANGES_PENDING')
      assert.equal((await call()).status, 409)
    })
    await t.test('rejection needs no replacement or note and never changes courses or seats', async () => {
      reset()
      const before = structuredClone(schedules[0].courses), counts = slots.map(slot => slot.assignedCount)
      assert.equal((await call({ body: { decision: 'reject' } })).status, 200)
      assert.equal(requests[0].status, 'Rejected')
      assert.deepEqual(schedules[0].courses, before)
      assert.deepEqual(slots.map(slot => slot.assignedCount), counts)
      assert.equal((await call({ requestId: id(82), body: { decision: 'reject', responseNote: 'Keep the current tutorial.' } })).status, 200)
      assert.equal(actions.at(-1).action, 'SLOT_CHANGE_REJECTED')
      assert.equal(schedules[0].status, 'Ready for Student Review')
    })
    await t.test('clashes, full seats, invalid types, unpublished offerings and closed schedules reject approval', async () => {
      reset()
      for (const [replacementSlotId, status] of [[id(54), 409], [id(59), 409], [id(53), 400], [id(99), 400]]) assert.equal((await call({ body: { decision: 'approve', replacementSlotId } })).status, status)
      offering.isPublished = false
      assert.equal((await call()).status, 409)
      offering.isPublished = true
      for (const status of ['Draft', 'Processed']) { schedules[0].status = status; assert.equal((await call()).status, 409) }
      assert.equal(requests[0].status, 'Pending')
    })
    await t.test('failed source release, validation or audit rolls back the new seat, schedule and request decision', async () => {
      for (const failure of ['source', 'validation', 'audit', 'ready-audit']) {
        reset()
        if (failure === 'source') slots.find(slot => slot._id === id(50)).assignedCount = 0
        if (failure === 'validation') valid = false
        if (failure === 'audit') failAudit = true
        if (failure === 'ready-audit') failAudit = 'ready'
        assert.equal((await call()).status, failure.endsWith('audit') ? 500 : 409)
        assert.equal(slots.find(slot => slot._id === id(51)).assignedCount, 0)
        assert.deepEqual(schedules[0].courses[0].lectureSlots, [id(50)])
        assert.equal(requests[0].status, 'Pending')
        assert.equal(schedules[0].status, 'Ready for Student Review')
        assert.equal(actions.length, 0)
      }
    })
    await t.test('two decisions cannot assign the same final seat; the loser retains the original seat and Pending request', async () => {
      reset()
      const race = await Promise.all([call(), call({ student: students[1], requestId: id(81), user: users[0] })])
      assert.deepEqual(race.map(row => row.status).sort(), [200, 409])
      assert.equal(slots.find(slot => slot._id === id(51)).assignedCount, 1)
      const loser = race.findIndex(row => row.status === 409)
      assert.equal(requests[loser].status, 'Pending')
      assert.deepEqual(schedules[loser].courses[0].lectureSlots, [id(loser ? 56 : 50)])
      assert.equal(slots.find(slot => slot._id === id(loser ? 56 : 50)).assignedCount, 1)
    })
    await t.test('decision and optional-note payloads are validated', async () => {
      reset()
      for (const body of [{ decision: 'approve' }, { decision: 'other' }, { decision: 'reject', responseNote: 1 }, { decision: 'reject', responseNote: 'x'.repeat(2001) }]) assert.equal((await call({ body })).status, 400)
    })
  } finally {
    targets.forEach(([target, key], i) => { target[key] = originals[i] })
    if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret
    await new Promise(resolve => server.close(resolve))
  }
})
