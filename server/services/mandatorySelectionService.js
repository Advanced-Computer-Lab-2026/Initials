const Curriculum = require('../models/Curriculum')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const Registration = require('../models/Registration')
const CourseOffering = require('../models/CourseOffering')
const { buildMandatoryCandidates } = require('./mandatoryCourseService')
const approvalsService = require('./advisingApprovals')
const { calculateAllowance } = require('./advisingEligibility')
const { offeringProblem } = require('./bachelorProjectService')

async function loadMandatorySelection(student, termId) {
  const [curriculum, results, registrations, offerings, approvals] = await Promise.all([
    student.curriculum ? Curriculum.findById(student.curriculum).lean() : null,
    CourseResult.find({ student: student._id }).lean(),
    Registration.find({ student: student._id, status: 'current' }).lean(),
    CourseOffering.find({ term: termId }).populate('course').lean(),
    approvalsService.getExtraHoursApprovals(student, termId),
  ])
  const ids = [...new Set([...(curriculum?.requirements || []).flatMap(row => row.courseIds || []).map(String), ...results.map(row => String(row.course))])]
  const courses = await Course.find({ _id: { $in: ids } }).lean()
  let candidates = buildMandatoryCandidates(student, curriculum, courses, results, registrations)
  const removed = await approvalsService.getApprovedMandatoryCourseIds(student, candidates.map(course => course.id))
  candidates = candidates.filter(course => !removed.includes(course.id))
  const completed = new Set(results.filter(row => row.countsTowardCompletion).map(row => String(row.course)))
  const mandatory = candidates.map(course => {
    const offering = offerings.find(offering => String(offering.course?._id) === course.id)
    let unavailableReason = 'No published offering in this term.'
    if (offering) {
      // Mandatory English courses need not belong to the bachelor humanities list.
      unavailableReason = offeringProblem({ ...offering, course: { ...offering.course, courseType: 'core' } }, student, completed)
    }
    return { ...course, offeringId: offering?._id || null, unavailableReason }
  })
  return { mandatory, offerings, approvals, completed, allowance: calculateAllowance(student) }
}

function approvedHoursFor(courses, approvals) {
  const covered = new Map()
  for (const approval of approvals) {
    let remaining = Number.isFinite(approval.hours) ? Math.max(0, approval.hours) : 0
    const approvedIds = new Set((approval.courses || []).map(String))
    for (const course of courses) {
      const id = String(course._id)
      if (!approvedIds.has(id)) continue
      const previous = covered.get(id) || 0
      const hours = Math.min(remaining, Math.max(0, course.creditHours - previous))
      covered.set(id, previous + hours)
      remaining -= hours
    }
  }
  return [...covered.values()].reduce((total, hours) => total + hours, 0)
}

function validateMandatoryPriority(selection, courses, { bachelor = false } = {}) {
  const selected = new Set(courses.map(course => String(course._id)))
  const mandatory = new Set(selection.mandatory.map(course => course.id))
  const missing = selection.mandatory.filter(course => !course.unavailableReason && !selected.has(course.id))
  const optional = courses.some(course => !mandatory.has(String(course._id)))
  if (optional && missing.length) return 'Select all available mandatory courses before adding other courses.'
  const hours = courses.reduce((total, course) => total + course.creditHours, 0)
  const allowed = selection.allowance.allowedHours
  if (allowed === null) return 'A valid GPA and semester are required to calculate the credit-hour allowance.'
  const approved = selection.allowance.increaseAllowed ? approvedHoursFor(courses, selection.approvals) : 0
  if (hours > Math.min(34, allowed + approved)) return 'The selection exceeds the credit-hour allowance. Approved extra hours for the selected courses are required.'
  // Req. 60 permits accompanying hours to await approval; Req. 63 still prevents skipping mandatory courses.
  if (!bachelor && optional && hours > allowed && approved === 0) return 'Mandatory courses consume the allowance. Other courses require approved extra hours.'
  return null
}

module.exports = { loadMandatorySelection, approvedHoursFor, validateMandatoryPriority }
