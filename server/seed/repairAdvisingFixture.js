// Repairs an empty-history development fixture from its actual curriculum and published offerings.
// Preview first: node seed/repairAdvisingFixture.js --student-id <id>
// Apply explicitly: add --apply. Existing result history is never overwritten.
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })
const mongoose = require('mongoose')
const Student = require('../models/Student')
const Curriculum = require('../models/Curriculum')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const CourseOffering = require('../models/CourseOffering')
const Registration = require('../models/Registration')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const Term = require('../models/Term')
const { pickCurrentTerm } = require('../utils/termRules')
const { requiredSessionsOf, findOverlap } = require('../utils/groupRules')
const { calculateAllowance } = require('../services/advisingEligibility')
const { validateAdvisingSchedule } = require('../services/advisingScheduleValidation')

const key = value => String(value?._id ?? value)
const fields = { lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }
const slotIds = schedule => (schedule.courses || []).flatMap(row => Object.values(fields).flatMap(field => row[field] || [])).map(key)
const requestedId = process.argv[process.argv.indexOf('--student-id') + 1]

async function planFixture(session) {
  const scope = query => session ? query.session(session) : query
  const student = await scope(Student.findOne({ studentId: requestedId, studentType: 'Advising', isActive: true })).lean()
  if (!student) throw Error('Active advising student not found.')
  if (await scope(CourseResult.countDocuments({ student: student._id }))) throw Error('Existing academic result history found; refusing to overwrite it.')
  if (await scope(Registration.countDocuments({ student: student._id }))) throw Error('Existing registrations found; review them before repairing this fixture.')
  const terms = await scope(Term.find({})).lean()
  const term = pickCurrentTerm(terms)
  if (!term) throw Error('No current academic term exists.')
  const schedule = await scope(StudentSchedule.findOne({ student: student._id, term: term._id }))
  if (!schedule || schedule.status !== 'Draft' || schedule.bachelorProject?.season || (schedule.extraHours?.total > 0 && ['Paid', 'Deferred'].includes(schedule.extraHours.paymentStatus))) throw Error('Only an unpaid ordinary Draft with empty academic history can be repaired.')
  const curriculum = await scope(Curriculum.findById(student.curriculum)).lean()
  if (!curriculum) throw Error('A curriculum must already be assigned.')
  const courses = await scope(Course.find({})).lean()
  const courseMap = new Map(courses.map(course => [key(course), course]))
  const requiredIds = new Set(curriculum.requirements.filter(row => row.requiredCount === row.courseIds.length).flatMap(row => row.courseIds).map(key))
  const offerings = await scope(CourseOffering.find({ term: term._id, isPublished: true })).lean()
  const selectedOfferings = new Set(schedule.courses.map(row => key(row.courseOffering)))
  const candidates = offerings.filter(offering => {
    const course = courseMap.get(key(offering.course))
    return course && requiredIds.has(key(course)) && course.courseType === 'core' && course.recommendedSemester === student.currentSemester - 1 && course.offeringSeason.includes(term.season) && offering.eligibleGroups.some(group => group.major === student.major && group.semester === student.currentSemester)
  }).sort((a, b) => Number(selectedOfferings.has(key(b))) - Number(selectedOfferings.has(key(a))) || courseMap.get(key(a.course)).creditHours - courseMap.get(key(b.course)).creditHours || courseMap.get(key(a.course)).courseCode.localeCompare(courseMap.get(key(b.course)).courseCode))
  const dependsOn = (courseId, targetIds, visited = new Set()) => {
    if (visited.has(courseId)) return false
    visited.add(courseId)
    return (courseMap.get(courseId)?.prerequisites || []).some(id => targetIds.has(key(id)) || dependsOn(key(id), targetIds, visited))
  }
  const chosen = []
  for (const offering of candidates) {
    const proposed = [...chosen, offering].map(row => key(row.course))
    if (proposed.some(id => dependsOn(id, new Set(proposed.filter(other => other !== id))))) continue
    chosen.push(offering)
    if (chosen.length === 3) break
  }
  if (chosen.length !== 3) throw Error('Could not find three independent, eligible prior-semester retakes. No data was changed.')
  const retakes = new Set(chosen.map(row => key(row.course)))
  const historicalCourses = courses.filter(course => requiredIds.has(key(course)) && course.recommendedSemester < student.currentSemester && !dependsOn(key(course), retakes))
  const currentYear = Number(term.academicYear.slice(0, 4))
  const baseYear = currentYear - Math.floor(student.currentSemester / 2)
  const results = historicalCourses.map(course => {
    const year = baseYear + Math.floor((course.recommendedSemester - 1) / 2)
    const season = course.recommendedSemester % 2 ? 'Winter' : 'Spring'
    const historicalTerm = terms.find(row => row.academicYear === `${year}-${year + 1}` && row.season === season && new Date(row.termStart) < new Date(term.termStart))
    if (!historicalTerm) throw Error(`Missing historical ${season} ${year}-${year + 1} term for ${course.courseCode}.`)
    return { student: student._id, course: course._id, term: historicalTerm._id, attemptNumber: 1, examType: 'regular', finalGrade: retakes.has(key(course)) ? 5 : 2, outcome: retakes.has(key(course)) ? 'failed' : 'passed', countsTowardCompletion: !retakes.has(key(course)) }
  })
  const completed = new Set(results.filter(row => row.countsTowardCompletion).map(row => key(row.course)))
  if (chosen.some(row => (courseMap.get(key(row.course)).prerequisites || []).some(id => !completed.has(key(id))))) throw Error('Chosen retakes have unresolved prerequisites.')
  const oldIds = new Set(slotIds(schedule))
  const slots = await scope(Slot.find({ _id: { $in: [...new Set([...oldIds, ...chosen.flatMap(row => row.slots.map(key))])] } })).lean()
  const slotsById = new Map(slots.map(slot => [key(slot), slot]))
  const tasks = chosen.flatMap(offering => {
    const available = offering.slots.map(id => slotsById.get(key(id))).filter(Boolean)
    const counts = requiredSessionsOf(available, courseMap.get(key(offering.course)))
    return Object.entries(counts).flatMap(([type, count]) => Array.from({ length: count }, () => ({ offering, type, options: available.filter(slot => slot.type === type && (oldIds.has(key(slot)) || slot.assignedCount < slot.capacity)).sort((a, b) => Number(oldIds.has(key(b))) - Number(oldIds.has(key(a)))) })))
  })
  const picked = []
  function findTimes(index) {
    if (index === tasks.length) return true
    for (const slot of tasks[index].options) {
      if (picked.some(item => key(item.slot) === key(slot)) || findOverlap([...picked.map(item => item.slot), slot])) continue
      picked.push({ ...tasks[index], slot })
      if (findTimes(index + 1)) return true
      picked.pop()
    }
    return false
  }
  if (!findTimes(0)) throw Error('No clash-free session combination is available. No data was changed.')
  const assignments = chosen.map(offering => ({ courseOffering: offering._id, creditHours: courseMap.get(key(offering.course)).creditHours, ...Object.fromEntries(Object.entries(fields).map(([type, field]) => [field, picked.filter(item => key(item.offering) === key(offering) && item.type === type).map(item => item.slot._id)])) }))
  const hours = assignments.reduce((total, row) => total + row.creditHours, 0)
  const proposedStudent = { ...student, gpa: Number.isFinite(student.gpa) ? student.gpa : 2.5 }
  const allowance = calculateAllowance(proposedStudent)
  if (allowance.allowedHours === null || hours > allowance.allowedHours) throw Error('The proposed fixture exceeds the real credit allowance.')
  return { student, term, schedule, results, chosen, assignments, hours, courses, proposedStudent }
}

async function main() {
  if (!process.argv.includes('--student-id') || !/^\d{2}-\d{4,5}$/.test(requestedId)) throw Error('Provide --student-id with a valid student ID.')
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 })
  const initial = await planFixture()
  console.log(JSON.stringify({ studentId: initial.student.studentId, name: initial.student.fullName, semester: initial.student.currentSemester, completedCourses: initial.results.filter(row => row.countsTowardCompletion).length, retakes: initial.chosen.map(row => initial.courses.find(course => key(course) === key(row.course)).courseCode), creditHours: initial.hours, sessionCount: slotIds({ courses: initial.assignments }).length }, null, 2))
  if (!process.argv.includes('--apply')) return
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      const plan = await planFixture(session)
      const oldIds = new Set(slotIds(plan.schedule)), nextIds = new Set(slotIds({ courses: plan.assignments }))
      for (const id of oldIds) if (!nextIds.has(id)) {
        const released = await Slot.updateOne({ _id: id, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session })
        if (released.modifiedCount !== 1) throw Error('An old seat count is inconsistent; transaction rolled back.')
      }
      for (const id of nextIds) if (!oldIds.has(id)) {
        const reserved = await Slot.updateOne({ _id: id, $expr: { $lt: ['$assignedCount', '$capacity'] } }, { $inc: { assignedCount: 1 } }, { session })
        if (reserved.modifiedCount !== 1) throw Error('A selected session filled; transaction rolled back.')
      }
      await CourseResult.insertMany(plan.results, { session, ordered: true })
      await Registration.insertMany(plan.chosen.map(row => ({ student: plan.student._id, course: row.course, term: plan.term._id, status: 'current' })), { session, ordered: true })
      await Student.updateOne({ _id: plan.student._id }, { $set: { gpa: plan.proposedStudent.gpa, completedHours: plan.results.filter(row => row.countsTowardCompletion).reduce((sum, row) => sum + plan.courses.find(course => key(course) === key(row.course)).creditHours, 0) } }, { session })
      plan.schedule.courses = plan.assignments
      plan.schedule.totalCreditHours = plan.hours
      plan.schedule.scheduleType = 'Advising'
      plan.schedule.extraHours = { total: 0, approvalStatus: 'Not Required', paymentStatus: 'Not Required' }
      await plan.schedule.save({ session })
      const validation = await validateAdvisingSchedule(plan.proposedStudent, plan.term, plan.schedule, { session })
      if (!validation.processable) throw Error(`Fixture still has blocking issues: ${validation.issues.map(issue => issue.message).join('; ')}`)
      await WorkflowAction.create([{ student: plan.student._id, term: plan.term._id, action: 'DRAFT_SAVED', reason: 'Initialized missing academic history and a coherent retake draft.', performedBy: { name: 'Academic data setup', role: 'system' } }], { session })
    })
  } finally { await session.endSession() }
  console.log('Academic history and current registrations saved. Draft passes the real validator; it remains Draft for manual review and processing.')
}
main().catch(error => { console.error(`Fixture repair failed (${error.name}): ${error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[database]')}`); process.exitCode = 1 }).finally(() => mongoose.disconnect())
