const { test } = require('node:test')
const assert = require('node:assert/strict')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const Student = require('../models/Student')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const WorkflowAction = require('../models/WorkflowAction')
const app = require('../src/app')

test('Req 59 authenticates staff, rejects other users, and derives status from events', async () => {
  const secret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'req59-test-secret'
  const staff = ['coordinator', 'administrator', 'ta', 'ta', 'student', 'dr'].map((role, i) => ({
    _id: String(i + 1).padStart(24, '0'), role, isActive: true, inAdvisingSystem: i === 2,
  }))
  const studentId = '000000000000000000000009'
  const targets = [[User, 'findById'], [Student, 'findOne'], [Course, 'find'], [CourseResult, 'find'], [WorkflowAction, 'aggregate']]
  const originals = targets.map(([target, key]) => target[key])
  User.findById = id => ({ select: async () => staff.find(user => user._id === String(id)) })
  Student.findOne = filter => ({ lean: async () => filter._id === studentId ? {
    _id: studentId, studentType: 'Advising', currentSemester: 5, gpa: 3.7,
    advisingReason: 'Probation', scheduleStatus: 'Manually entered incorrect value',
  } : null })
  Course.find = CourseResult.find = () => ({ lean: async () => [] })
  WorkflowAction.aggregate = async () => [{ _id: studentId, action: 'DRAFT_SAVED' }]
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/advising-info/`
  const request = (user, id = studentId) => fetch(base + id, { headers: user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {} })
  try {
    assert.equal((await request()).status, 401)
    for (const user of staff.slice(0, 3)) {
      const response = await request(user)
      assert.equal(response.status, 200)
      assert.match(response.headers.get('cache-control'), /no-store/)
      const data = await response.json()
      assert.equal(data.scheduleStatus, 'Draft')
      assert.equal(data.creditHourAllowance.allowedHours, 23)
      assert.equal(data.bachelorEligibility.eligible, false)
      assert.match(data.bachelorEligibility.reason, /semesters 8, 9 or 10/)
      assert.equal(data.advisingReason, 'Probation')
    }
    for (const user of staff.slice(3)) assert.equal((await request(user)).status, 403)
    assert.equal((await request(staff[0], 'invalid')).status, 400)
    assert.equal((await request(staff[0], '000000000000000000000099')).status, 404)
    staff[0].isActive = false
    assert.equal((await request(staff[0])).status, 401)
  } finally {
    targets.forEach(([target, key], i) => { target[key] = originals[i] })
    if (secret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = secret
    await new Promise(resolve => server.close(resolve))
  }
})
