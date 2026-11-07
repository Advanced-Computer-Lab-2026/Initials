const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const app = require('../src/app')

// Opt in: RUN_MONGO_SLOT_TESTS=1 node --test tests/advisingSlotsMongo.test.js
// Only the uniquely named temporary database below is created and removed.
test('MongoDB: competing slot assignments and rollback use real transactions', { skip: process.env.RUN_MONGO_SLOT_TESTS !== '1' }, async () => {
  const dbName = `initials_slot_test_${randomBytes(8).toString('hex')}`
  const id = n => new mongoose.Types.ObjectId(String(n).padStart(24, '0'))
  let server
  try {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { dbName, autoIndex: false, serverSelectionTimeoutMS: 10000 })
    const db = mongoose.connection.db
    const staff = id(1), students = [id(10), id(11)], term = id(20), course = id(30), offering = id(40)
    const tutorial = id(50), lecture = id(51), alternateLecture = id(52)
    await db.collection('users').insertMany([
      { _id: staff, role: 'coordinator', fullName: 'Slot Verification Coordinator', isActive: true },
      ...students.map((_id, index) => ({ _id, __t: 'Student', role: 'student', fullName: `Isolated Slot Student ${index}`, studentId: `99-990${index}`, studentType: 'Advising', isActive: true })),
    ])
    await db.collection('terms').insertOne({ _id: term, season: 'Winter', academicYear: '2026-2027' })
    await db.collection('courses').insertOne({ _id: course, courseCode: 'VERIFY 101', name: 'Isolated slot verification', creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 0 })
    await db.collection('slots').insertMany([
      { _id: lecture, type: 'lecture', day: 'Monday', startTime: '09:00', endTime: '11:00', capacity: 1 },
      { _id: tutorial, type: 'tutorial', day: 'Monday', startTime: '10:00', endTime: '12:00', capacity: 2 },
      { _id: alternateLecture, type: 'lecture', day: 'Monday', startTime: '09:00', endTime: '11:00', capacity: 2 },
    ].map(row => ({ ...row, assignedCount: 0, groupNumber: 1, room: 'Verification only', instructor: null })))
    await db.collection('courseofferings').insertOne({ _id: offering, term, course, isPublished: true, slots: [tutorial, lecture, alternateLecture] })
    await db.collection('studentschedules').insertMany(students.map(student => ({ student, term, status: 'Draft', totalCreditHours: 4, courses: [{ courseOffering: offering, creditHours: 4, lectureSlots: [], tutorialSlots: [], labSlots: [] }] })))
    await db.createCollection('workflowactions')
    server = app.listen(0, '127.0.0.1')
    await new Promise(resolve => server.once('listening', resolve))
    const token = jwt.sign({ id: String(staff) }, process.env.JWT_SECRET, { expiresIn: '5m' })
    async function assign(student, slotIds) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/advising-drafts/${student}/courses/${offering}/slots`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ termId: String(term), slotIds: slotIds.map(String) }) })
      const body = await response.json()
      return { status: response.status, body }
    }
    const race = await Promise.all(students.map(student => assign(student, [lecture])))
    assert.deepEqual(race.map(response => response.status).sort(), [200, 409], JSON.stringify(race))
    assert.equal((await db.collection('slots').findOne({ _id: lecture })).assignedCount, 1)
    const winner = students[race.findIndex(response => response.status === 200)]
    const loser = students[race.findIndex(response => response.status === 409)]
    assert.equal((await assign(winner, [lecture])).status, 200)
    assert.equal((await db.collection('slots').findOne({ _id: lecture })).assignedCount, 1)

    // The tutorial is reserved first by ID; the full lecture must roll that reservation back.
    await db.collection('slots').updateOne({ _id: tutorial }, { $set: { day: 'Tuesday' } })
    assert.equal((await assign(loser, [tutorial, lecture])).status, 409)
    assert.equal((await db.collection('slots').findOne({ _id: tutorial })).assignedCount, 0)
    assert.deepEqual((await db.collection('studentschedules').findOne({ student: loser })).courses[0].tutorialSlots, [])

    // Concurrent writes to one student's draft must retry and detect the resulting clash.
    await db.collection('slots').updateOne({ _id: tutorial }, { $set: { day: 'Monday' } })
    const clashRace = await Promise.all([assign(loser, [tutorial]), assign(loser, [alternateLecture])])
    assert.deepEqual(clashRace.map(response => response.status).sort(), [200, 409], JSON.stringify(clashRace))
    const saved = await db.collection('studentschedules').findOne({ student: loser })
    assert.equal(saved.courses[0].lectureSlots.length + saved.courses[0].tutorialSlots.length, 1)

    // Two changes competing for a final replacement seat must preserve the loser's original.
    const finalLecture = id(53)
    await db.collection('slots').insertOne({ _id: finalLecture, type: 'lecture', day: 'Thursday', startTime: '09:00', endTime: '11:00', capacity: 1, assignedCount: 0, groupNumber: 2, room: 'Verification alternative', instructor: null })
    await db.collection('courseofferings').updateOne({ _id: offering }, { $push: { slots: finalLecture } })
    for (const [index, student] of students.entries()) {
      await db.collection('studentschedules').updateOne({ student }, { $set: { 'courses.0.lectureSlots': [index === 0 ? lecture : alternateLecture], 'courses.0.tutorialSlots': [] } })
    }
    await db.collection('slots').updateMany({ _id: { $in: [lecture, alternateLecture] } }, { $set: { assignedCount: 1 } })
    await db.collection('slots').updateOne({ _id: tutorial }, { $set: { assignedCount: 0 } })
    async function edit(student, oldSlot, replacement) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/advising-drafts/${student}/courses/${offering}/slots/${oldSlot}`, { method: replacement ? 'PUT' : 'DELETE', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ termId: String(term), ...(replacement ? { replacementSlotId: String(replacement) } : {}) }) })
      return { status: response.status, body: await response.json() }
    }
    const changes = await Promise.all(students.map((student, index) => edit(student, index === 0 ? lecture : alternateLecture, finalLecture)))
    assert.deepEqual(changes.map(response => response.status).sort(), [200, 409], JSON.stringify(changes))
    assert.equal((await db.collection('slots').findOne({ _id: finalLecture })).assignedCount, 1)
    for (const [index, student] of students.entries()) {
      const expected = changes[index].status === 200 ? finalLecture : index === 0 ? lecture : alternateLecture
      const draft = await db.collection('studentschedules').findOne({ student })
      assert.deepEqual(draft.courses[0].lectureSlots.map(String), [String(expected)])
      assert.equal((await db.collection('slots').findOne({ _id: index === 0 ? lecture : alternateLecture })).assignedCount, changes[index].status === 200 ? 0 : 1)
    }
    const changeWinner = students[changes.findIndex(response => response.status === 200)]
    assert.equal((await edit(changeWinner, finalLecture)).status, 200)
    assert.equal((await db.collection('slots').findOne({ _id: finalLecture })).assignedCount, 0)
    assert.equal((await edit(changeWinner, finalLecture)).status, 404)
    assert.equal((await db.collection('slots').findOne({ _id: finalLecture })).assignedCount, 0)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName && /^initials_slot_test_[a-f0-9]{16}$/.test(dbName)) await mongoose.connection.db.dropDatabase()
    await mongoose.disconnect()
  }
})
