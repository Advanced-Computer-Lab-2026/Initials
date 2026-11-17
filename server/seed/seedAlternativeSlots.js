// Add alternatives to the published Winter/Spring 2026–2027 test offerings.
// Dry run by default. --apply backs up affected offerings and appends new slots.
require('dotenv').config({ quiet: true })
const mongoose = require('mongoose')
const { Slot } = require('../models/Slot')
const { requiredSessionsOf, groupForTutorial, findOverlap } = require('../utils/groupRules')

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, serverSelectionTimeoutMS: 10000 })
  const db = mongoose.connection.db
  const terms = await db.collection('terms').find({ academicYear: '2026-2027', season: { $in: ['Winter', 'Spring'] } }).toArray()
  if (terms.length !== 2) throw Error('Both 2026-2027 Winter and Spring terms are required.')
  const [offerings, courses, staff, existingSlots] = await Promise.all([
    db.collection('courseofferings').find({ term: { $in: terms.map(term => term._id) } }).toArray(),
    db.collection('courses').find({}).toArray(), db.collection('instructors').find({}).toArray(), db.collection('slots').find({}).toArray(),
  ])
  const slotMap = new Map(existingSlots.map(slot => [String(slot._id), slot]))
  const planned = []
  const updates = []
  const occupied = new Map()
  for (const offering of offerings) {
    const key = String(offering.term)
    if (!occupied.has(key)) occupied.set(key, [])
    occupied.get(key).push(...(offering.slots || []).map(id => slotMap.get(String(id))).filter(Boolean))
  }
  for (const offering of offerings.filter(row => row.isPublished)) {
    const course = courses.find(row => String(row._id) === String(offering.course))
    if (!course) throw Error('A published offering has a missing course.')
    const slots = (offering.slots || []).map(id => slotMap.get(String(id))).filter(Boolean)
    const required = requiredSessionsOf(slots, course)
    if (!Object.values(required).some(Boolean)) continue
    const groups = new Map()
    for (const slot of slots) {
      const group = slot.type === 'lecture' ? slot.groupNumber : groupForTutorial(slot.groupNumber)
      if (!groups.has(group)) groups.set(group, { lecture: 0, tutorial: 0, lab: 0 })
      if (slot.type in required) groups.get(group)[slot.type]++
    }
    let complete = [...groups.values()].filter(group => Object.entries(required).every(([type, count]) => group[type] >= count)).length
    let group = Math.max(0, ...groups.keys()) + 1
    const added = []
    while (complete < 3) {
      const bundle = []
      for (const [type, count] of Object.entries(required)) {
        const linkedIds = [...(offering.instructors || []), ...slots.map(slot => slot.instructor).filter(Boolean)]
        const teachingStaff = staff.filter(person => linkedIds.some(id => String(id) === String(person._id)))
        const english = ['AS102', 'SM101', 'CPS402', 'RPW401'].includes(course.courseCode.replace(/\s/g, '').toUpperCase())
        const staffType = type === 'lecture' && !english ? 'dr' : 'ta'
        const linked = teachingStaff.filter(person => person.staffType === staffType)
        const instructors = linked.length ? linked : staff.filter(person => person.staffType === staffType)
        if (count && !instructors.length) throw Error(`${course.courseCode}: no ${staffType} assigned for ${type}. No changes were written.`)
        for (let number = 0; number < count; number++) {
          let choice
          for (const instructor of instructors) {
            for (const day of ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']) {
              for (let hour = 8; hour <= 18; hour += 2) {
                const candidate = { day, startTime: `${String(hour).padStart(2, '0')}:00`, endTime: `${String(hour + 2).padStart(2, '0')}:00` }
                const room = `C${3 + group}.${String(100 + planned.length + added.length + bundle.length).padStart(3, '0')}`
                const busy = occupied.get(String(offering.term)).some(other => findOverlap([candidate, other]) && (String(other.instructor) === String(instructor._id) || other.room === room))
                if (!busy && !bundle.some(other => findOverlap([candidate, other]))) {
                  choice = { _id: new mongoose.Types.ObjectId(), ...candidate, type, groupNumber: type === 'lecture' ? group : (group - 1) * 10 + 1, room, instructor: instructor._id, capacity: 30, assignedCount: 0, createdAt: new Date(), updatedAt: new Date() }
                  break
                }
              }
              if (choice) break
            }
            if (choice) break
          }
          if (!choice) throw Error(`${course.courseCode}: not enough free instructor times for alternatives. No changes were written.`)
          bundle.push(choice)
          occupied.get(String(offering.term)).push(choice)
        }
      }
      added.push(...bundle)
      complete++
      group++
    }
    if (added.length) {
      planned.push(...added)
      updates.push({ offering, slots: added.map(slot => slot._id) })
    }
  }
  for (const slot of planned) await new Slot(slot).validate()
  let backupId = null
  if (process.argv.includes('--apply') && planned.length) {
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const backup = await db.collection('academic_test_data_backups').insertOne({ kind: 'add-alternative-course-times', createdAt: new Date(), offerings: updates.map(update => update.offering), addedSlotIds: planned.map(slot => slot._id) }, { session })
        backupId = backup.insertedId
        await db.collection('slots').insertMany(planned, { session })
        for (const update of updates) {
          const instructors = [...new Map(planned.filter(slot => update.slots.some(id => String(id) === String(slot._id))).map(slot => [String(slot.instructor), slot.instructor])).values()]
          const result = await db.collection('courseofferings').updateOne({ _id: update.offering._id, updatedAt: update.offering.updatedAt }, { $addToSet: { slots: { $each: update.slots }, instructors: { $each: instructors } }, $set: { updatedAt: new Date() } }, { session })
          if (result.modifiedCount !== 1) throw Error('An offering changed during planning. No changes were applied.')
        }
      })
    } finally { await session.endSession() }
  }
  console.log(JSON.stringify({ applied: process.argv.includes('--apply'), affectedOfferings: updates.length, addedSlots: planned.length, backupId, targetAlternatives: 3, studentSchedulesChanged: false }))
}

run().catch(error => { console.error(error.message); process.exitCode = 1 }).finally(() => mongoose.disconnect())
