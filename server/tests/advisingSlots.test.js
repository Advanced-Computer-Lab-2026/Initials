const { test } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const CourseOffering = require('../models/CourseOffering')
const { Slot } = require('../models/Slot')
const WorkflowAction = require('../models/WorkflowAction')
const app = require('../src/app')

test('Req 75–76 lists saved-course slots and reserves seats transactionally without timetable clashes', async t => {
  const id = n => String(n).padStart(24, '0')
  const oldSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'advising-slots-test'
  const users = [{ _id: id(1), role: 'coordinator', isActive: true }, { _id: id(2), role: 'ta', inAdvisingSystem: true, isActive: true }, { _id: id(3), role: 'student', isActive: true }, { _id: id(4), role: 'ta', inAdvisingSystem: false, isActive: true }]
  const students = [10, 11].map(n => ({ _id: id(n), advisor: id(99), role: 'student', studentType: 'Advising', isActive: true }))
  const term = { _id: id(20) }
  const slots = [
    { _id: id(50), type: 'lecture', day: 'Monday', startTime: '09:00', endTime: '11:00', capacity: 1 },
    { _id: id(51), type: 'lecture', day: 'Monday', startTime: '12:00', endTime: '14:00', capacity: 5 },
    { _id: id(52), type: 'tutorial', day: 'Tuesday', startTime: '09:00', endTime: '11:00', capacity: 5 },
    { _id: id(53), type: 'lab', day: 'Wednesday', startTime: '09:00', endTime: '11:00', capacity: 5 },
    { _id: id(54), type: 'lecture', day: 'Monday', startTime: '10:00', endTime: '12:00', capacity: 5 },
  ].map(row => ({ ...row, assignedCount: 0, room: 'C7.101', groupNumber: 1, instructor: { fullName: 'Mona Ashraf' } }))
  const offering = { _id: id(40), term: term._id, isPublished: true, course: { courseCode: 'CSEN 701', name: 'Test course', lectureHours: 2, tutorialHours: 2, labHours: 2 }, slots: slots.slice(0, 4) }
  const assignment = offeringId => ({ courseOffering: offeringId, creditHours: 4, lectureSlots: [], tutorialSlots: [], labSlots: [] })
  const schedules = students.map(student => ({ _id: id(60 + Number(student._id)), student: student._id, term: term._id, status: 'Draft', courses: [assignment(offering._id)], async save() { return this } }))
  let latestAction = 'DRAFT_SAVED'
  let failWorkflow = false
  const actions = []
  const targets = [[User, 'findById'], [Student, 'findOne'], [Term, 'findById'], [StudentSchedule, 'findOne'], [CourseOffering, 'findOne'], [CourseOffering, 'find'], [Slot, 'find'], [Slot, 'updateOne'], [WorkflowAction, 'aggregate'], [WorkflowAction, 'create'], [mongoose, 'startSession']]
  const originals = targets.map(([target, key]) => target[key])
  const query = value => ({ populate() { return this }, session() { return this }, async lean() { return value } })
  User.findById = value => ({ select: async () => users.find(user => user._id === String(value)) })
  Student.findOne = filter => {
    assert.equal(Object.hasOwn(filter, 'advisor'), false, 'Student assignment must not restrict advising access')
    return query(students.find(student => student._id === String(filter._id)))
  }
  Term.findById = value => query(String(value) === term._id ? term : null)
  StudentSchedule.findOne = filter => {
    const row = schedules.find(schedule => schedule.student === String(filter.student) && schedule.term === String(filter.term))
    return { lean: async () => row, session: async () => row }
  }
  CourseOffering.findOne = filter => query(String(filter._id) === offering._id && String(filter.term) === term._id ? offering : null)
  CourseOffering.find = () => query([offering])
  Slot.find = filter => query(slots.filter(slot => filter._id.$in.map(String).includes(slot._id)))
  Slot.updateOne = async (filter, update, options) => {
    assert.ok(options.session)
    const slot = slots.find(slot => slot._id === String(filter._id))
    if (update.$inc.assignedCount === -1) {
      assert.deepEqual(filter.assignedCount, { $gt: 0 })
      if (!slot || slot.assignedCount <= 0) return { modifiedCount: 0 }
      slot.assignedCount--
      return { modifiedCount: 1 }
    }
    assert.deepEqual(filter.$expr, { $lt: ['$assignedCount', '$capacity'] })
    assert.deepEqual(update, { $inc: { assignedCount: 1 } })
    if (!slot || slot.assignedCount >= slot.capacity) return { modifiedCount: 0 }
    slot.assignedCount++
    return { modifiedCount: 1 }
  }
  WorkflowAction.aggregate = async () => students.map(student => ({ _id: student._id, action: latestAction }))
  WorkflowAction.create = async rows => { if (failWorkflow) throw Error('Simulated workflow failure'); actions.push(...rows); return rows }
  // Serialize isolated test transactions and restore every write on failure.
  // The assertions above also require the controller to use MongoDB's guarded atomic update.
  let queue = Promise.resolve()
  mongoose.startSession = async () => ({ async withTransaction(work) {
    const previous = queue
    let release
    queue = new Promise(resolve => { release = resolve })
    await previous
    const counts = slots.map(slot => slot.assignedCount)
    const courses = schedules.map(schedule => structuredClone(schedule.courses))
    const actionCount = actions.length
    try { await work() } catch (error) {
      slots.forEach((slot, index) => { slot.assignedCount = counts[index] })
      schedules.forEach((schedule, index) => { schedule.courses = courses[index] })
      actions.length = actionCount
      throw error
    } finally { release() }
  }, async endSession() {} })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  async function request({ user = users[0], student = students[0], offeringId = offering._id, termId = term._id, ids, list = false, oldId, replacementId, remove = false, replacing } = {}) {
    const path = `/api/advising-drafts/${student._id}/${list ? 'course-times' : `courses/${offeringId}/slots${oldId ? `/${oldId}` : ''}`}`
    const method = remove ? 'DELETE' : oldId ? 'PUT' : ids === undefined ? 'GET' : 'POST'
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}${method === 'GET' ? `?termId=${termId}${replacing ? `&replacingSlotId=${replacing}` : ''}` : ''}`, {
      method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify({ termId, slotIds: ids, replacementSlotId: replacementId }) }),
    })
    return { status: response.status, body: await response.json() }
  }
  try {
    await t.test('roles, identifiers, saved courses and capacities', async () => {
      assert.equal((await request({ user: null })).status, 401)
      for (const user of users.slice(2)) assert.equal((await request({ user })).status, 403)
      assert.equal((await request({ termId: 'invalid' })).status, 400)
      assert.equal((await request({ termId: id(99) })).status, 404)
      assert.equal((await request({ offeringId: id(99) })).status, 409)
      const listing = await request({ list: true })
      assert.equal(listing.body.courses[0].code, 'CSEN 701')
      const response = await request({ user: users[1] })
      assert.equal(response.status, 200)
      assert.deepEqual(response.body.required, { lecture: 1, tutorial: 1, lab: 1 })
      assert.equal(response.body.slots[0].remainingCapacity, 1)
      assert.equal(response.body.slots[0].instructor, 'Mona Ashraf')
      assert.equal(actions.length, 0)
    })
    await t.test('an advisor can assign, change and remove slots for another advisor\'s student', async () => {
      assert.notEqual(students[0].advisor, users[1]._id)
      assert.equal((await request({ user: users[1], ids: [slots[0]._id] })).status, 200)
      assert.equal((await request({ user: users[1], oldId: slots[0]._id, replacementId: slots[1]._id })).status, 200)
      assert.equal((await request({ user: users[1], oldId: slots[1]._id, remove: true })).status, 200)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [])
      assert.equal(slots[0].assignedCount, 0)
      assert.equal(slots[1].assignedCount, 0)
    })
    await t.test('rejects wrong offerings, excess sessions, unpublished and locked drafts', async () => {
      assert.equal((await request({ ids: [slots[4]._id] })).status, 400)
      assert.equal((await request({ ids: [slots[0]._id, slots[0]._id] })).status, 400)
      assert.equal((await request({ ids: [slots[0]._id, slots[1]._id] })).status, 409)
      offering.isPublished = false
      assert.equal((await request({ ids: [slots[0]._id] })).status, 409)
      offering.isPublished = true
      latestAction = 'SENT_FOR_REVIEW'
      assert.equal((await request()).body.canEdit, false)
      assert.equal((await request({ ids: [slots[0]._id] })).status, 409)
      latestAction = 'DRAFT_SAVED'
      schedules[0].status = 'Processed'
      assert.equal((await request({ ids: [slots[0]._id] })).status, 409)
      schedules[0].status = 'Draft'
    })
    await t.test('partial assignments persist and duplicate clicks never consume another seat', async () => {
      assert.equal((await request({ ids: [slots[0]._id] })).status, 200)
      assert.equal(slots[0].assignedCount, 1)
      assert.deepEqual(schedules[0].courses[0].tutorialSlots, [])
      const actionCount = actions.length
      assert.equal((await request({ ids: [slots[0]._id] })).status, 200)
      assert.equal(slots[0].assignedCount, 1)
      assert.equal(actions.length, actionCount)
      const view = (await request()).body
      assert.equal(view.slots[0].selected, true)
      assert.equal(view.slots[0].remainingCapacity, 0)
      assert.equal((await request({ student: students[1], ids: [slots[0]._id] })).status, 409)
    })
    await t.test('overlaps, full seats and failed writes roll back the entire assignment', async () => {
      slots[2].day = 'Monday'
      slots[2].startTime = '10:00'
      assert.equal((await request({ ids: [slots[2]._id] })).status, 409)
      assert.match((await request()).body.slots[2].conflict, /Overlaps/)
      slots[2].day = 'Tuesday'
      slots[2].startTime = '09:00'
      slots[3].assignedCount = slots[3].capacity
      assert.equal((await request({ ids: [slots[2]._id, slots[3]._id] })).status, 409)
      assert.equal(slots[2].assignedCount, 0)
      assert.deepEqual(schedules[0].courses[0].tutorialSlots, [])
      slots[3].assignedCount = 0
      failWorkflow = true
      assert.equal((await request({ ids: [slots[2]._id, slots[3]._id] })).status, 500)
      assert.equal(slots[2].assignedCount, 0)
      assert.equal(slots[3].assignedCount, 0)
      failWorkflow = false
      assert.equal((await request({ ids: [slots[2]._id, slots[3]._id] })).status, 200)
      assert.equal(slots[2].assignedCount, 1)
      assert.equal(slots[3].assignedCount, 1)
    })
    await t.test('competing requests cannot both reserve the last seat', async () => {
      schedules.forEach(schedule => { schedule.courses = [assignment(offering._id)] })
      slots.forEach(slot => { slot.assignedCount = 0 })
      const responses = await Promise.all(students.map(student => request({ student, ids: [slots[0]._id] })))
      assert.deepEqual(responses.map(response => response.status).sort(), [200, 409])
      assert.equal(slots[0].assignedCount, 1)
      assert.equal(schedules.reduce((count, schedule) => count + schedule.courses[0].lectureSlots.length, 0), 1)
    })
    await t.test('clashes include other courses; adjacent sessions are allowed', async () => {
      schedules[0].courses = [assignment(offering._id), { ...assignment(id(41)), lectureSlots: [slots[4]._id] }]
      assert.equal((await request({ ids: [slots[0]._id] })).status, 409)
      assert.equal((await request({ ids: [slots[1]._id] })).status, 200)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [slots[1]._id])
    })
    await t.test('Req 77 replaces a slot even if it overlaps only the original session', async () => {
      schedules.forEach(schedule => { schedule.courses = [assignment(offering._id)] })
      slots.forEach(slot => { slot.assignedCount = 0 })
      slots[1].startTime = '10:00'
      slots[1].endTime = '12:00'
      assert.equal((await request({ ids: [slots[0]._id] })).status, 200)
      assert.ok((await request()).body.slots[1].conflict)
      assert.equal((await request({ replacing: slots[0]._id })).body.slots[1].conflict, null)
      assert.equal((await request({ oldId: slots[0]._id, replacementId: slots[2]._id })).status, 400) // Wrong type.
      assert.equal((await request({ oldId: slots[0]._id, replacementId: slots[4]._id })).status, 400) // Wrong offering.
      slots[1].assignedCount = slots[1].capacity
      assert.equal((await request({ oldId: slots[0]._id, replacementId: slots[1]._id })).status, 409)
      assert.equal(slots[0].assignedCount, 1)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [slots[0]._id])
      slots[1].assignedCount = 0
      failWorkflow = true
      assert.equal((await request({ oldId: slots[0]._id, replacementId: slots[1]._id })).status, 500)
      assert.equal(slots[0].assignedCount, 1)
      assert.equal(slots[1].assignedCount, 0)
      failWorkflow = false
      assert.equal((await request({ oldId: slots[0]._id, replacementId: slots[1]._id })).status, 200)
      assert.equal(slots[0].assignedCount, 0)
      assert.equal(slots[1].assignedCount, 1)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [slots[1]._id])
    })
    await t.test('Req 77 still rejects clashes with other assigned sessions', async () => {
      schedules[0].courses.push({ ...assignment(id(41)), lectureSlots: [slots[4]._id] })
      assert.equal((await request({ oldId: slots[1]._id, replacementId: slots[0]._id })).status, 409)
      assert.equal(slots[1].assignedCount, 1)
      schedules[0].courses.pop()
    })
    await t.test('Req 78 removes sessions, releases seats once, and preserves the course', async () => {
      for (const user of users.slice(2)) assert.equal((await request({ user, oldId: slots[1]._id, remove: true })).status, 403)
      latestAction = 'SENT_FOR_REVIEW'
      assert.equal((await request({ oldId: slots[1]._id, remove: true })).status, 409)
      latestAction = 'DRAFT_SAVED'
      failWorkflow = true
      assert.equal((await request({ oldId: slots[1]._id, remove: true })).status, 500)
      assert.equal(slots[1].assignedCount, 1)
      failWorkflow = false
      offering.isPublished = false // Cleanup is allowed for an unpublished offering.
      assert.equal((await request()).body.canRemove, true)
      assert.equal((await request({ oldId: slots[1]._id, remove: true })).status, 200)
      assert.equal(slots[1].assignedCount, 0)
      assert.equal(schedules[0].courses.length, 1)
      assert.deepEqual(schedules[0].courses[0].lectureSlots, [])
      assert.equal((await request({ oldId: slots[1]._id, remove: true })).status, 404)
      assert.equal(slots[1].assignedCount, 0)
      offering.isPublished = true
    })
    await t.test('tutorial and lab replacements use the same reservation and release rules', async () => {
      for (const [index, type, field] of [[2, 'tutorial', 'tutorialSlots'], [3, 'lab', 'labSlots']]) {
        const alternative = { ...slots[index], _id: id(55 + index), day: 'Thursday', assignedCount: 0 }
        slots.push(alternative)
        offering.slots.push(alternative)
        assert.equal((await request({ ids: [slots[index]._id] })).status, 200)
        assert.equal((await request({ oldId: slots[index]._id, replacementId: alternative._id })).status, 200, type)
        assert.equal(slots[index].assignedCount, 0)
        assert.equal(alternative.assignedCount, 1)
        assert.deepEqual(schedules[0].courses[0][field], [alternative._id])
        assert.equal((await request({ oldId: alternative._id, remove: true })).status, 200)
        assert.equal(alternative.assignedCount, 0)
      }
    })
  } finally {
    targets.forEach(([target, key], index) => { target[key] = originals[index] })
    if (oldSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = oldSecret
    await new Promise(resolve => server.close(resolve))
  }
})
