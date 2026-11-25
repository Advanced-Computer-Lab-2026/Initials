const { test } = require('node:test')
const assert = require('node:assert/strict')
const Student = require('../models/Student')
const WorkflowAction = require('../models/WorkflowAction')
const { getStudentDetails } = require('../controllers/studentController')

const response = () => ({ code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } })

test('student summary retains current workflow and profile without loading history', async t => {
  const student = { _id: '670000000000000000000041', role: 'student', fullName: 'Student', email: 'student@example.com', studentId: '59-2010', studentType: 'Advising', major: 'CS', currentSemester: 5, isActive: true }
  t.mock.method(Student, 'findOne', filter => {
    assert.equal(filter.role, 'student')
    assert.equal(filter._id, student._id)
    return { populate: () => ({ lean: async () => student }) }
  })
  t.mock.method(WorkflowAction, 'findOne', filter => {
    assert.equal(filter.student, student._id)
    return { sort(order) {
      assert.deepEqual(order, { completedAt: -1, _id: -1 })
      return { lean: async () => ({ action: 'DRAFT_SAVED', completedAt: '2026-11-24T10:00:00Z' }) }
    } }
  })
  t.mock.method(WorkflowAction, 'find', () => { throw new Error('Summary must not load every workflow action') })
  t.mock.method(WorkflowAction, 'aggregate', () => { throw new Error('Summary must not aggregate processing history') })
  const res = response()
  await getStudentDetails({ params: { id: student._id }, query: { view: 'summary' } }, res)
  assert.equal(res.code, 200)
  assert.equal(res.body.workflowStatus, 'Draft')
  assert.equal(res.body.gucEmail, student.email)
  assert.equal(res.body.currentSemester, 5)
  assert.equal(res.body.lastUpdatedAt, '2026-11-24T10:00:00Z')
  assert.equal('history' in res.body, false)
  assert.equal('scheduleHistory' in res.body, false)
})

test('summary still rejects missing students before reading workflow data', async t => {
  t.mock.method(Student, 'findOne', () => ({ populate: () => ({ lean: async () => null }) }))
  t.mock.method(WorkflowAction, 'findOne', () => { throw new Error('No workflow lookup for a missing student') })
  const res = response()
  await getStudentDetails({ params: { id: '670000000000000000000041' }, query: { view: 'summary' } }, res)
  assert.equal(res.code, 404)
})
