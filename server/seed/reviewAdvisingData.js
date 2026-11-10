const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })
const mongoose = require('mongoose')
const Student = require('../models/Student')
const CourseResult = require('../models/CourseResult')
const Course = require('../models/Course')
const Curriculum = require('../models/Curriculum')
const Registration = require('../models/Registration')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const CourseOffering = require('../models/CourseOffering')
const { pickCurrentTerm } = require('../utils/termRules')
const { Slot } = require('../models/Slot')
const { findOverlap } = require('../utils/groupRules')

async function main() {
  const studentId = process.argv[process.argv.indexOf('--student-id') + 1]
  if (!process.argv.includes('--student-id') || !/^\d{2}-\d{4,5}$/.test(studentId)) throw Error('Provide --student-id with a valid student ID.')
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 })
  const students = await Student.find({ studentType: 'Advising', studentId }).select('studentId fullName currentSemester major curriculum isActive gpa role studentType').lean()
  const courses = await Course.find({}).lean()
  const offerings = await CourseOffering.find({}).lean()
  const code = id => courses.find(course => String(course._id) === String(id))?.courseCode || String(id)
  const term = pickCurrentTerm(await Term.find({}).lean())
  for (const student of students) {
    const [results, registrations, schedules, curriculum] = await Promise.all([
      CourseResult.find({ student: student._id }).lean(), Registration.find({ student: student._id }).lean(),
      StudentSchedule.find({ student: student._id }).lean(), student.curriculum ? Curriculum.findById(student.curriculum).lean() : null,
    ])
    if (process.argv.includes('--clash-test')) {
      const schedule = schedules.find(row => String(row.term) === String(term?._id))
      if (!schedule) throw Error('No schedule in the current term.')
      const fields = ['lectureSlots', 'tutorialSlots', 'labSlots']
      const selectedIds = schedule.courses.flatMap(row => fields.flatMap(field => row[field] || [])).map(String)
      const relevant = offerings.filter(row => schedule.courses.some(assignment => String(assignment.courseOffering) === String(row._id)))
      const allSlots = await Slot.find({ _id: { $in: [...new Set([...selectedIds, ...relevant.flatMap(row => row.slots.map(String))])] } }).lean()
      const selectedSlots = allSlots.filter(slot => selectedIds.includes(String(slot._id)))
      const courseFor = slot => code(relevant.find(row => row.slots.some(id => String(id) === String(slot._id)))?.course)
      const describe = slot => ({ course: courseFor(slot), type: slot.type, group: slot.groupNumber, day: slot.day, time: `${slot.startTime}-${slot.endTime}` })
      const clashes = [], safe = []
      for (const original of selectedSlots) {
        const offering = relevant.find(row => row.slots.some(id => String(id) === String(original._id)))
        for (const alternative of allSlots.filter(slot => slot.type === original.type && !selectedIds.includes(String(slot._id)) && offering.slots.some(id => String(id) === String(slot._id)))) {
          const conflict = selectedSlots.find(slot => String(slot._id) !== String(original._id) && findOverlap([slot, alternative]))
          const candidate = { original: describe(original), replacement: describe(alternative), remainingCapacity: alternative.capacity - alternative.assignedCount, ...(conflict ? { clashesWith: describe(conflict) } : {}) }
          if (conflict) clashes.push(candidate)
          else if (candidate.remainingCapacity > 0) safe.push(candidate)
        }
      }
      console.log(JSON.stringify({ studentId, name: student.fullName, status: schedule.status, term: `${term.season} ${term.academicYear}`, assigned: selectedSlots.map(describe), clashExamples: clashes.slice(0, 3), safeExamples: safe.slice(0, 3) }, null, 2))
      continue
    }
    if (process.argv.includes('--summary')) {
      const schedule = schedules.find(row => String(row.term) === String(term?._id))
      const validation = schedule ? await require('../services/advisingScheduleValidation').validateAdvisingSchedule(student, term, schedule) : null
      console.log(JSON.stringify({ studentId, name: student.fullName, completed: results.filter(row => row.countsTowardCompletion).length, failed: results.filter(row => row.outcome === 'failed').map(row => code(row.course)), currentRegistrations: registrations.filter(row => row.status === 'current').map(row => code(row.course)), status: schedule?.status, courses: schedule?.courses.length, creditHours: schedule?.totalCreditHours, validation }, null, 2))
      continue
    }
    console.log(JSON.stringify({
      studentId: student.studentId, name: student.fullName, semester: student.currentSemester, major: student.major, active: student.isActive,
      curriculum: curriculum?.name, curriculumCourses: curriculum?.requirements.flatMap(row => row.courseIds.map(code)),
      results: results.map(row => ({ course: code(row.course), outcome: row.outcome, completed: row.countsTowardCompletion, term: row.term })),
      registrations: registrations.map(row => ({ course: code(row.course), status: row.status })),
      schedules: schedules.map(row => ({ term: row.term, status: row.status, courses: row.courses.map(assignment => { const course = courses.find(course => String(course._id) === String(offerings.find(offering => String(offering._id) === String(assignment.courseOffering))?.course)); return { code: course?.courseCode, semester: course?.recommendedSemester, prerequisites: course?.prerequisites.map(code), slots: [...assignment.lectureSlots, ...assignment.tutorialSlots, ...assignment.labSlots].length } }) })), currentTerm: term ? { id: term._id, season: term.season, year: term.academicYear } : null,
    }, null, 2))
  }
}
main().catch(error => { console.error('Advising data review failed:', error.name); process.exitCode = 1 }).finally(() => mongoose.disconnect())
