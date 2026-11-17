// Adds test offerings for the existing 2026-2027 Winter/Spring terms.
// Existing schedules, grades, slots and valid offering assignments are preserved.
require('dotenv').config({ quiet: true })
const mongoose = require('mongoose')
const CourseOffering = require('../models/CourseOffering')
const Instructor = require('../models/Instructor')
const { Slot } = require('../models/Slot')

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']
const STAFF_NAMES = {
  dr: ['Dr. Ahmed Farouk', 'Dr. Dina Sherif', 'Dr. Hossam Fathy', 'Dr. Rania Adel', 'Dr. Tamer Hassan', 'Dr. Yasmin Khalil', 'Dr. Amr Soliman'],
  ta: ['Mona Ashraf', 'Omar Samir', 'Farida Mostafa', 'Youssef Hatem', 'Hana Mahmoud', 'Kareem Nasser', 'Nada Wael'],
}
const now = new Date()
const oid = () => new mongoose.Types.ObjectId()

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, serverSelectionTimeoutMS: 10000 })
  const db = mongoose.connection.db
  const [terms, courses, existing, instructors, savedSlots] = await Promise.all([
    db.collection('terms').find({ academicYear: '2026-2027', season: { $in: ['Winter', 'Spring'] } }).toArray(),
    db.collection('courses').find({}).sort({ courseCode: 1 }).toArray(),
    db.collection('courseofferings').find({}).toArray(),
    db.collection('instructors').find({}).toArray(),
    db.collection('slots').find({}).toArray(),
  ])
  if (terms.length !== 2) throw new Error('Both Winter and Spring 2026-2027 terms must exist.')

  const newStaff = []
  function testInstructor(type, number) {
    const email = `offering-test-${type}-${number}@example.invalid`
    let staff = instructors.find(person => person.email === email) || newStaff.find(person => person.email === email)
    if (!staff) {
      const fullName = STAFF_NAMES[type][number === 'repair' ? 6 : number - 1]
      staff = { _id: oid(), email, fullName, staffType: type, courseNames: [], majors: ['CS', 'DMET'], createdAt: now, updatedAt: now }
      newStaff.push(staff)
    }
    return staff._id
  }

  const newSlots = []
  const newOfferings = []
  const repairs = []
  const busy = new Map()
  const summary = []
  for (const term of terms) {
    let created = 0
    for (const [index, course] of courses.entries()) {
      if (!(course.offeringSeason || []).includes(term.season)) continue
      const isEnglish = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'].includes(course.courseCode)
      const saved = existing.find(row => String(row.term) === String(term._id) && String(row.course) === String(course._id))
      if (saved) {
        // Repair missing instructors without replacing the student's saved slot assignments.
        if (!saved.instructors?.length && saved.slots?.length && saved.eligibleGroups?.length) {
          const staff = isEnglish ? [testInstructor('ta', 'repair')] : [testInstructor('dr', 'repair'), testInstructor('ta', 'repair')]
          repairs.push({ updateOne: { filter: { _id: saved._id }, update: { $set: { instructors: staff, isPublished: true, updatedAt: now } } } })
        }
        continue
      }

      const majors = new Set()
      for (const major of course.facultyMajor || []) {
        if (major === 'University-wide') { majors.add('CS'); majors.add('DMET') }
        else if (/computer science|^CS$/i.test(major)) majors.add('CS')
        else if (major === 'DMET') majors.add('DMET')
      }
      if (!majors.size || !Number.isInteger(course.recommendedSemester)) throw new Error(`Invalid major/semester for ${course.courseCode}`)
      const eligibleGroups = []
      for (const major of majors) {
        for (let semester = course.recommendedSemester; semester <= 10; semester++) eligibleGroups.push({ major, semester })
      }

      const assistant = testInstructor('ta', index % 6 + 1)
      // English is taught exclusively by TAs, including any lecture-type slots.
      const lecturer = isEnglish ? assistant : testInstructor('dr', index % 6 + 1)
      const offering = { _id: oid(), course: course._id, term: term._id, instructors: [...new Set([lecturer, assistant])], eligibleGroups, slots: [], isPublished: true, createdAt: now, updatedAt: now }
      const required = {
        lecture: Math.ceil((course.lectureHours || 0) / 2),
        tutorial: Math.ceil((course.tutorialHours || 0) / 2),
        lab: Math.ceil((course.labHours || 0) / 2),
      }
      // Legacy catalogue entries with no contact hours use the existing slot-count fallback.
      if (!required.lecture && !required.tutorial && !required.lab) required.lecture = 1
      const courseTimes = new Set()
      for (const [type, count] of Object.entries(required)) {
        const instructor = type === 'lecture' ? lecturer : assistant
        const key = `${term._id}:${instructor}`
        if (!busy.has(key)) {
          const occupied = new Set()
          for (const row of existing.filter(row => String(row.term) === String(term._id))) {
            for (const slotId of row.slots || []) {
              const slot = savedSlots.find(slot => String(slot._id) === String(slotId) && String(slot.instructor) === String(instructor))
              if (slot) occupied.add(`${slot.day}:${slot.startTime}`)
            }
          }
          busy.set(key, occupied)
        }
        for (let session = 0; session < count; session++) {
          let selected
          for (const day of DAYS) {
            for (let hour = 8; hour < 18; hour += 2) {
              const startTime = `${String(hour).padStart(2, '0')}:00`
              const timeKey = `${day}:${startTime}`
              if (!selected && !busy.get(key).has(timeKey) && !courseTimes.has(timeKey)) selected = { day, startTime, endTime: `${String(hour + 2).padStart(2, '0')}:00`, timeKey }
            }
          }
          if (!selected) throw new Error(`No test slot available for ${course.courseCode}`)
          busy.get(key).add(selected.timeKey)
          courseTimes.add(selected.timeKey)
          const slot = { _id: oid(), type, groupNumber: type === 'lecture' ? 2 : 12, day: selected.day, startTime: selected.startTime, endTime: selected.endTime, room: `TEST-${index + 1}-${type}`, capacity: 30, assignedCount: 0, instructor, createdAt: now, updatedAt: now }
          newSlots.push(slot)
          offering.slots.push(slot._id)
        }
      }
      newOfferings.push(offering)
      created++
    }
    summary.push({ season: term.season, created })
  }

  // Validate the generated records before writing any of them.
  for (const staff of newStaff) await new Instructor(staff).validate()
  for (const slot of newSlots) await new Slot(slot).validate()
  for (const offering of newOfferings) await new CourseOffering(offering).validate()

  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      if (newStaff.length) await db.collection('instructors').insertMany(newStaff, { session })
      if (newSlots.length) await db.collection('slots').insertMany(newSlots, { session })
      if (newOfferings.length) await db.collection('courseofferings').insertMany(newOfferings, { session })
      if (repairs.length) await db.collection('courseofferings').bulkWrite(repairs, { session })
    })
  } finally { await session.endSession() }

  for (const item of summary) {
    const term = terms.find(term => term.season === item.season)
    item.publishedTotal = await db.collection('courseofferings').countDocuments({ term: term._id, isPublished: true })
  }
  console.log(JSON.stringify({ academicYear: '2026-2027', terms: summary, createdSlots: newSlots.length, createdTestInstructors: newStaff.length, repairedOfferings: repairs.length, studentRecordsChanged: false }))
}

seed().catch(error => {
  console.error('Test offering setup failed:', error.name)
  process.exitCode = 1
}).finally(() => mongoose.disconnect())
