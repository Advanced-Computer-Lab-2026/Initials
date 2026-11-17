const { test } = require('node:test')
const assert = require('node:assert/strict')
const Student = require('../models/Student')
const WorkflowAction = require('../models/WorkflowAction')
const { listStudentWorkflowStatuses, searchStudents, getStudentDetails } = require('../controllers/studentController')
const { listStudents } = require('../controllers/scheduleLookupController')

test('Student lists, search and details exclude teaching staff even if student fields exist', async () => {
  const rows = [
    { _id: '000000000000000000000001', fullName: 'Student', role: 'student', studentType: 'Advising', isActive: true },
    { _id: '000000000000000000000002', fullName: 'Teaching Assistant', role: 'ta', studentType: 'Advising', isActive: true },
    { _id: '000000000000000000000003', fullName: 'Doctor', role: 'dr', studentType: 'Normal', isActive: true },
  ]
  const targets = [[Student, 'find'], [Student, 'findOne'], [WorkflowAction, 'aggregate'], [WorkflowAction, 'find']]
  const originals = targets.map(([target, key]) => target[key])
  function query(filter, single) {
    assert.equal(filter.role, 'student')
    const found = rows.filter(row => row.role === filter.role &&
      (typeof filter.studentType === 'string' ? row.studentType === filter.studentType : filter.studentType.$in.includes(row.studentType)) &&
      (!filter._id || filter._id === row._id))
    const chain = { populate() { return chain }, select() { return chain }, sort() { return chain }, limit() { return chain }, async lean() { return single ? found[0] : found } }
    return chain
  }
  Student.find = filter => query(filter, false)
  Student.findOne = filter => query(filter, true)
  WorkflowAction.aggregate = async () => []
  WorkflowAction.find = () => ({ sort: () => ({ lean: async () => [] }) })
  const response = () => ({ code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } })
  try {
    for (const handler of [listStudentWorkflowStatuses, searchStudents]) {
      const res = response()
      await handler({ query: { q: 'Student' } }, res)
      assert.equal(res.code, 200)
      assert.equal(res.body.length, 1)
      assert.equal(res.body[0].fullName, 'Student')
    }
    const lookup = response()
    await listStudents({ query: {} }, lookup)
    assert.equal(lookup.code, 200)
    assert.equal(lookup.body.students.length, 1)
    const details = response()
    await getStudentDetails({ params: { id: rows[1]._id } }, details)
    assert.equal(details.code, 404)
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
  }
})
