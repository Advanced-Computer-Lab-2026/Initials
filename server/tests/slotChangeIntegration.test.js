const notifications = require('../services/notificationDispatcher');
require('node:test').beforeEach(t => { t.mock.method(notifications, 'safeEmit', async () => ({ delivered: 1 })); });
const test = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const Term = require('../models/Term')
const Schedule = require('../models/StudentSchedule')
const Offering = require('../models/CourseOffering')
const { Slot } = require('../models/Slot')
const Request = require('../models/SlotChangeRequest')
const Action = require('../models/WorkflowAction')
const { createMySlotChangeRequest } = require('../controllers/slotChangeRequestController')

test('a preference-only submission creates a decidable request and records the workflow action together', async t => {
  const id = () => new mongoose.Types.ObjectId()
  const tx = { withTransaction: callback => callback(), endSession() {} }
  const term = id(), student = id(), offering = id(), original = id()
  const schedule = {
    _id: id(), term, status: 'Ready for Student Review', courses: [{ courseOffering: offering, tutorialSlots: [original] }],
    async save({ session }) { assert.equal(session, tx) },
  }
  t.mock.method(Term, 'findById', () => ({ select: async () => ({ advisingDeadline: new Date(Date.now() + 60000) }) }))
  t.mock.method(mongoose, 'startSession', async () => tx)
  t.mock.method(Schedule, 'findOne', () => ({ session: async () => schedule }))
  t.mock.method(Offering, 'findOne', () => ({
    populate() { return this }, session() { return this },
    lean: async () => ({ slots: [{ _id: original, type: 'tutorial' }] }),
  }))
  t.mock.method(Slot, 'find', () => ({ session() { return this }, lean: async () => [] }))
  t.mock.method(Request, 'create', async ([data], { session }) => {
    assert.equal(session, tx)
    const request = new Request(data)
    await request.validate()
    return [request]
  })
  const audit = t.mock.method(Action, 'create', async ([action], { session }) => {
    assert.equal(session, tx)
    assert.equal(action.action, 'CHANGE_REQUESTED')
  })
  const res = { status(code) { this.code = code; return this }, json(body) { this.body = body } }
  await createMySlotChangeRequest({
    user: { _id: student, role: 'student', studentType: 'Advising' },
    body: { termId: String(term), courseOfferingId: String(offering), componentType: 'tutorial', currentSlotId: String(original), preferenceNote: 'Afternoons' },
  }, res, err => { throw err })
  assert.equal(res.code, 201)
  const { request } = res.body
  assert.ok(request.schedule.equals(schedule._id))
  assert.ok(request.originalSlot.equals(original))
  assert.equal(request.preferenceNote, 'Afternoons')
  assert.equal(request.replacementSlot, undefined)
  assert.equal(schedule.requestRevision, 1)
  assert.equal(audit.mock.callCount(), 1)
})
