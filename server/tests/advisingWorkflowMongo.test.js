const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const mongoose = require('mongoose')
const jwt = require('jsonwebtoken')
const app = require('../src/app')

// RUN_MONGO_WORKFLOW_TESTS=1 node --test tests/advisingWorkflowMongo.test.js
// All writes and cleanup are confined to a uniquely named temporary database.
test('MongoDB: review, atomic request decisions/final-seat race, approval/payment blocks, processing race and reopening', { skip: process.env.RUN_MONGO_WORKFLOW_TESTS !== '1' }, async () => {
  const dbName = `initials_wf_${randomBytes(8).toString('hex')}`
  const id = n => new mongoose.Types.ObjectId(String(n).padStart(24, '0'))
  const originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = 'isolated-advising-workflow-test'
  let server
  try {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { dbName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 })
    const db = mongoose.connection.db
    const coordinator = id(1), advisor = id(2), student = id(10), otherStudent = id(11), term = id(20), course = id(30), rpw = id(31), curriculum = id(40), offering = id(50)
    const lecture = id(60), tutorial = id(61), lab = id(62), alternate = id(63)
    await db.collection('users').insertMany([
      { _id: coordinator, role: 'coordinator', isActive: true, fullName: 'Workflow Coordinator' },
      { _id: advisor, role: 'ta', inAdvisingSystem: true, isActive: true, fullName: 'Unassigned Advisor' },
      ...[student, otherStudent].map((_id, i) => ({ _id, __t: 'Student', role: 'student', studentType: 'Advising', fullName: `Workflow Student ${i}`, studentId: `99-880${i}`, currentSemester: 5, major: 'CS', curriculum, gpa: 2, isActive: true, advisor: id(99) })),
    ])
    await db.collection('terms').insertOne({ _id: term, academicYear: '2026-2027', season: 'Winter' })
    await db.collection('courses').insertMany([
      { _id: course, courseCode: 'CSEN 301', name: 'Workflow verification course', courseType: 'core', recommendedSemester: 3, creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 2, offeringSeason: ['Winter'], prerequisites: [] },
      { _id: rpw, courseCode: 'RPW 401', name: 'Research Paper Writing', courseType: 'huma', recommendedSemester: 4, creditHours: 2, prerequisites: [] },
    ])
    await db.collection(require('../models/Curriculum').collection.name).insertOne({ _id: curriculum, name: 'Isolated workflow curriculum', major: 'CS', requirements: [course, rpw].map((courseId, i) => ({ key: `course-${i}`, courseIds: [courseId], requiredCount: 1 })) })
    await db.collection('courseresults').insertMany([
      { student, course, term, outcome: 'failed', countsTowardCompletion: false },
      { student, course: rpw, term, outcome: 'passed', countsTowardCompletion: true },
    ])
    await db.collection('courseofferings').insertOne({ _id: offering, course, term, isPublished: true, eligibleGroups: [{ major: 'CS', semester: 5 }], slots: [lecture, tutorial, lab, alternate] })
    await db.collection('slots').insertMany([
      { _id: lecture, type: 'lecture', day: 'Monday', assignedCount: 1, capacity: 1 },
      { _id: tutorial, type: 'tutorial', day: 'Tuesday', assignedCount: 1, capacity: 1 },
      { _id: lab, type: 'lab', day: 'Wednesday', assignedCount: 1, capacity: 1 },
      { _id: alternate, type: 'lecture', day: 'Thursday', assignedCount: 0, capacity: 2 },
    ].map(row => ({ ...row, startTime: '09:00', endTime: '11:00', groupNumber: 1, room: 'Isolated workflow room' })))
    await db.collection('studentschedules').insertOne({ student, term, status: 'Draft', totalCreditHours: 4, courses: [{ courseOffering: offering, creditHours: 4, lectureSlots: [lecture], tutorialSlots: [tutorial], labSlots: [lab] }], extraHours: { total: 0, approvalStatus: 'Not Required', paymentStatus: 'Not Required' } })
    for (const name of ['workflowactions', 'slotchangerequests', 'extrahoursapprovals', 'mandatoryremovalrequests', 'registrations']) await db.createCollection(name)
    await db.collection('slotchangerequests').createIndex({ schedule: 1, originalSlot: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } })
    server = app.listen(0, '127.0.0.1')
    await new Promise(resolve => server.once('listening', resolve))
    async function request(path, user, method = 'GET', payload) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method, headers: { Authorization: `Bearer ${jwt.sign({ id: String(user) }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      })
      return { status: response.status, body: await response.json() }
    }
    const workflow = (action, payload = {}) => request(`/advising-drafts/${student}/${action}`, advisor, 'POST', { termId: String(term), ...payload })
    const validate = () => request(`/advising-drafts/${student}/validation?termId=${term}`, coordinator)
    const view = () => request(`/students/${student}/schedule?termId=${term}`, student)
    const submit = (who = student, original = lecture, replacement = alternate) => request('/advising-slot-requests', who, 'POST', { termId: String(term), originalSlotId: String(original), replacementSlotId: String(replacement), studentId: String(otherStudent) })
    const withdraw = requestId => request(`/advising-slot-requests/${requestId}`, student, 'DELETE', { termId: String(term) })
    const decide = (requestId, decision, replacementSlot, targetStudent = student, note = '') => request(`/advising-drafts/${targetStudent}/slot-requests/${requestId}/decision`, advisor, 'POST', { termId: String(term), decision, ...(replacementSlot ? { replacementSlotId: String(replacementSlot) } : {}), responseNote: note })

    assert.equal((await view()).status, 404)
    assert.equal((await submit()).status, 409)
    const initialValidation = await validate()
    assert.equal(initialValidation.body.validation.processable, true, JSON.stringify(initialValidation))
    await db.collection('studentschedules').updateOne({ student }, { $set: { 'courses.0.labSlots': [] } })
    assert.equal((await workflow('ready')).status, 409)
    await db.collection('studentschedules').updateOne({ student }, { $set: { 'courses.0.labSlots': [lab] } })
    assert.equal((await workflow('process')).status, 409)
    assert.equal((await workflow('ready')).status, 200)
    let visible = await view()
    assert.equal(visible.status, 200)
    assert.equal(visible.body.schedule.canRequestSlotChange, true)
    assert.equal(visible.body.schedule.canDownload, false)
    assert.equal((await request(`/advising-drafts/${student}`, student, 'PUT', { termId: String(term) })).status, 403)
    assert.equal((await submit(otherStudent)).status, 404)
    const options = await request(`/advising-slot-requests/options?termId=${term}&originalSlotId=${lecture}`, student)
    assert.equal(options.body.options[0].id, String(alternate))
    let pending = await submit()
    assert.equal(pending.status, 201)
    assert.equal(pending.body.request.student, String(student)) // Ignore client-supplied student identity.
    assert.equal((await submit()).status, 409)
    assert.equal((await db.collection('slots').findOne({ _id: alternate })).assignedCount, 0)
    assert.equal((await workflow('process')).status, 409)
    assert.ok((await validate()).body.validation.issues.some(issue => issue.code === 'PENDING_SLOT_REQUESTS'))
    assert.equal((await withdraw(pending.body.request._id)).status, 200)

    // Approve the exact replacement, reject a later request without changing seats, then restore the lecture.
    pending = await submit()
    const staffOptions = await request(`/advising-drafts/${student}/slot-requests/${pending.body.request._id}/options?termId=${term}`, advisor)
    assert.equal(staffOptions.status, 200)
    assert.equal(staffOptions.body.alternatives.find(slot => slot.id === String(alternate)).remainingCapacity, 2)
    assert.equal((await decide(pending.body.request._id, 'approve', alternate, student, 'This session is available.')).status, 200)
    assert.equal((await db.collection('slots').findOne({ _id: lecture })).assignedCount, 0)
    assert.equal((await db.collection('slots').findOne({ _id: alternate })).assignedCount, 1)
    assert.equal((await view()).body.schedule.status, 'Ready for Student Review')
    const studentHistory = await request(`/advising-slot-requests?termId=${term}`, student)
    assert.ok(studentHistory.body.requests.some(row => row.status === 'Approved' && row.responseNote === 'This session is available.' && row.approvedSlot._id === String(alternate)))
    assert.equal((await decide(pending.body.request._id, 'approve', alternate)).status, 409)
    const rejected = await submit(student, alternate, lecture)
    assert.equal((await decide(rejected.body.request._id, 'reject', undefined, student, 'Please keep the approved lecture.')).status, 200)
    assert.equal((await db.collection('slots').findOne({ _id: alternate })).assignedCount, 1)
    pending = await submit(student, alternate, lecture)
    assert.equal((await decide(pending.body.request._id, 'approve', lecture)).status, 200)

    // Two independent completed schedules compete for the same final replacement seat.
    const otherLecture = id(64), otherTutorial = id(65), otherLab = id(66), finalSeat = id(67)
    await db.collection('slots').insertMany([
      { _id: otherLecture, type: 'lecture', day: 'Monday', assignedCount: 1 },
      { _id: otherTutorial, type: 'tutorial', day: 'Tuesday', assignedCount: 1 },
      { _id: otherLab, type: 'lab', day: 'Wednesday', assignedCount: 1 },
      { _id: finalSeat, type: 'lecture', day: 'Thursday', assignedCount: 0 },
    ].map(row => ({ ...row, startTime: '12:00', endTime: '14:00', capacity: 1, groupNumber: 2, room: 'Isolated decision room' })))
    await db.collection('courseofferings').updateOne({ _id: offering }, { $push: { slots: { $each: [otherLecture, otherTutorial, otherLab, finalSeat] } } })
    await db.collection('courseresults').insertMany([{ student: otherStudent, course, term, outcome: 'failed', countsTowardCompletion: false }, { student: otherStudent, course: rpw, term, outcome: 'passed', countsTowardCompletion: true }])
    await db.collection('studentschedules').insertOne({ student: otherStudent, term, status: 'Ready for Student Review', scheduleType: 'Advising', readyAt: new Date(), totalCreditHours: 4, courses: [{ courseOffering: offering, creditHours: 4, lectureSlots: [otherLecture], tutorialSlots: [otherTutorial], labSlots: [otherLab] }], extraHours: { total: 0, approvalStatus: 'Not Required', paymentStatus: 'Not Required' } })
    const seatRequests = [await submit(student, lecture, finalSeat), await submit(otherStudent, otherLecture, finalSeat)]
    assert.ok(seatRequests.every(row => row.status === 201), JSON.stringify(seatRequests))
    const decisions = await Promise.all(seatRequests.map((row, i) => decide(row.body.request._id, 'approve', finalSeat, i ? otherStudent : student)))
    assert.deepEqual(decisions.map(row => row.status).sort(), [200, 409], JSON.stringify(decisions))
    assert.equal((await db.collection('slots').findOne({ _id: finalSeat })).assignedCount, 1)
    const loser = decisions.findIndex(row => row.status === 409)
    const loserRequest = await db.collection('slotchangerequests').findOne({ _id: new mongoose.Types.ObjectId(seatRequests[loser].body.request._id) })
    assert.equal(loserRequest.status, 'Pending')
    assert.equal((await db.collection('slots').findOne({ _id: loser ? otherLecture : lecture })).assignedCount, 1)
    assert.equal((await decide(loserRequest._id, 'reject', undefined, loser ? otherStudent : student)).status, 200)
    if (decisions[0].status === 200) {
      const restore = await submit(student, finalSeat, lecture)
      assert.equal((await decide(restore.body.request._id, 'approve', lecture)).status, 200)
    }
    assert.equal((await db.collection('studentschedules').findOne({ student })).status, 'Ready for Student Review')

    const approval = { student, term, courses: [course], hours: 2, status: 'Pending' }
    const inserted = await db.collection('extrahoursapprovals').insertOne(approval)
    assert.equal((await workflow('process')).status, 409)
    await db.collection('extrahoursapprovals').updateOne({ _id: inserted.insertedId }, { $set: { status: 'Approved' } })
    await db.collection('courses').updateOne({ _id: course }, { $set: { creditHours: 32 } })
    await db.collection('studentschedules').updateOne({ student }, { $set: { 'courses.0.creditHours': 32, totalCreditHours: 32, extraHours: { total: 2, approvalStatus: 'Approved', paymentStatus: 'Pending' } } })
    assert.ok((await validate()).body.validation.issues.some(issue => issue.code === 'PAYMENT_CHOICE'))
    assert.equal((await workflow('process')).status, 409)
    await db.collection('studentschedules').updateOne({ student }, { $set: { 'extraHours.paymentStatus': 'Deferred' } })
    await db.collection('extrahoursapprovals').updateOne({ _id: inserted.insertedId }, { $set: { activatedAt: new Date() } })

    // Exactly one can win: either processing closes submissions, or the new Pending request blocks processing.
    const [processed, racedRequest] = await Promise.all([workflow('process'), submit()])
    if (processed.status === 200) {
      assert.equal(racedRequest.status, 409)
      assert.equal(await db.collection('slotchangerequests').countDocuments({ student, status: 'Pending' }), 0)
    } else {
      assert.equal(processed.status, 409, JSON.stringify(processed))
      assert.equal(racedRequest.status, 201, JSON.stringify(racedRequest))
      assert.equal((await withdraw(racedRequest.body.request._id)).status, 200)
      assert.equal((await workflow('process')).status, 200)
    }
    visible = await view()
    assert.equal(visible.body.schedule.status, 'Processed')
    assert.equal(visible.body.schedule.canDownload, true)
    assert.equal(visible.body.schedule.canRequestSlotChange, false)
    assert.equal((await submit()).status, 409)
    assert.equal((await workflow('reopen', { reason: '   ' })).status, 400)
    assert.equal((await workflow('reopen', { reason: 'Correct the assigned lecture' })).status, 200)
    assert.equal((await view()).status, 404)
    assert.equal((await submit()).status, 409)
    const reopened = await db.collection('studentschedules').findOne({ student })
    assert.equal(reopened.status, 'Draft')
    assert.deepEqual(reopened.courses[0].lectureSlots.map(String), [String(lecture)])
    assert.equal((await db.collection('slots').findOne({ _id: lecture })).assignedCount, 1)
    assert.equal((await db.collection('workflowactions').findOne({ student, action: 'REOPENED' })).reason, 'Correct the assigned lecture')
    assert.equal((await workflow('ready')).status, 200)
    assert.equal((await view()).status, 200)
  } finally {
    if (server) await new Promise(resolve => server.close(resolve))
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName && /^initials_wf_[a-f0-9]{16}$/.test(dbName)) await mongoose.connection.db.dropDatabase()
    } finally {
      await mongoose.disconnect()
      if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret
    }
  }
})
