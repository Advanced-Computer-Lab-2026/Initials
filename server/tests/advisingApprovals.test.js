const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const approvals = require('../services/advisingApprovals')

test('schedule credit coverage requires activation after settlement, scoped to this student and term', async t => {
  const student = { _id: new mongoose.Types.ObjectId() }
  const term = new mongoose.Types.ObjectId()
  const session = {}
  t.mock.method(mongoose.connection, 'collection', name => {
    assert.equal(name, 'extrahoursapprovals')
    return { find(filter, options) {
      assert.deepEqual(filter.activatedAt, { $ne: null })
      assert.ok(filter.student.$in.some(id => String(id) === String(student._id)))
      assert.ok(filter.term.$in.some(id => String(id) === String(term)))
      assert.deepEqual(filter.status.$in, ['approved', 'Approved'])
      assert.equal(options.session, session)
      return { project: () => ({ toArray: async () => [] }) }
    } }
  })
  assert.deepEqual(await approvals.getExtraHoursApprovals(student, term, { session }), [])
})

test('approved but unsettled requests keep their courses locked through payment choice, payment and deferral', () => {
  const request = { courses: [{ course: 'extra' }], settlementStatus: 'AwaitingPaymentChoice' }
  const selection = { unsettledExtraHours: [request] }
  assert.match(approvals.courseSettlementMessage(selection, 'extra'), /choose payment or deferral/)
  assert.equal(approvals.courseSettlementMessage(selection, 'other'), '')
  request.settlementOption = 'PayNow'
  assert.match(approvals.courseSettlementMessage(selection, 'extra'), /complete payment/)
  request.settlementOption = 'Defer'
  assert.match(approvals.courseSettlementMessage(selection, 'extra'), /confirm deferral/)
  request.settlementStatus = 'Failed'
  assert.match(approvals.courseSettlementMessage(selection, 'extra'), /payment failed/)
  selection.unsettledExtraHours = []
  assert.equal(approvals.courseSettlementMessage(selection, 'extra'), '')
})
