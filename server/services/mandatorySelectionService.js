const Curriculum = require('../models/Curriculum')
const Course = require('../models/Course')
const CourseResult = require('../models/CourseResult')
const Registration = require('../models/Registration')
const CourseOffering = require('../models/CourseOffering')
const Term = require('../models/Term')
const { buildMandatoryCandidates } = require('./mandatoryCourseService')
const approvalsService = require('./advisingApprovals')
const { calculateAllowance, calculateBachelorEligibility } = require('./advisingEligibility')
const { offeringProblem } = require('./bachelorProjectService')

async function loadMandatorySelection(student, termId, { session, term } = {}) {
  const scope = query => session ? query.session(session) : query
  const reads = [
    () => student.curriculum ? scope(Curriculum.findById(student.curriculum)).lean() : null,
    () => scope(CourseResult.find({ student: student._id })).lean(),
    () => scope(Registration.find({ student: student._id, status: 'current' })).lean(),
    () => scope(CourseOffering.find({ term: termId }).populate('course')).lean(),
    () => approvalsService.getExtraHoursApprovals(student, termId, { session }),
    () => term || scope(Term.findById(termId)).lean(),
    () => approvalsService.getUnsettledExtraHoursRequests(student, termId, { session }),
  ]
  const values = []
  if (session) { for (const read of reads) values.push(await read()) }
  else values.push(...await Promise.all(reads.map(read => read())))
  const [curriculum, results, registrations, offerings, approvals, selectedTerm, unsettledExtraHours] = values
  const ids = [...new Set([...(curriculum?.requirements || []).flatMap(row => row.courseIds || []).map(String), ...results.map(row => String(row.course))])]
  const courses = await scope(Course.find({ _id: { $in: ids } })).lean()
  // Normal bachelor students choose their accompanying courses; advising mandatory priority does not apply.
  let candidates = student.studentType === 'Normal' ? [] : buildMandatoryCandidates(student, curriculum, courses, results, registrations)
  const removed = candidates.length ? await approvalsService.getApprovedMandatoryCourseIds(student, candidates.map(course => course.id), { session }) : []
  candidates = candidates.filter(course => !removed.includes(course.id))
  const completed = new Set(results.filter(row => row.countsTowardCompletion).map(row => String(row.course)))
  const inProgress = new Set(registrations.map(row => String(row.course)))
  const mandatory = candidates.map(course => {
    const offering = offerings.find(offering => String(offering.course?._id) === course.id)
    let unavailableReason = 'No published offering in this term.'
    if (offering) {
      // Mandatory English courses need not belong to the bachelor humanities list.
      unavailableReason = offeringProblem({ ...offering, course: { ...offering.course, courseType: 'core' } }, student, completed)
      if (!unavailableReason && selectedTerm && !(offering.course.offeringSeason || []).includes(selectedTerm.season)) unavailableReason = `Not offered in ${selectedTerm.season}.`
    }
    const catalogue = courses.find(row => String(row._id) === course.id)
    const waitingFor = (catalogue?.prerequisites || []).filter(id => !completed.has(String(id))).map(id => ({
      id: String(id), code: courses.find(row => String(row._id) === String(id))?.courseCode || 'Prerequisite course', inProgress: inProgress.has(String(id)),
    }))
    if (waitingFor.length) unavailableReason = `Complete ${waitingFor.map(row => `${row.code}${row.inProgress ? ' (currently taking)' : ''}`).join(', ')} first.`
    return { ...course, offeringId: offering?._id || null, unavailableReason, waitingFor, requiredThisTerm: !course.removalApproved && !unavailableReason }
  })
  return { mandatory, offerings, approvals, unsettledExtraHours, completed, allowance: calculateAllowance(student), bachelorEligibility: calculateBachelorEligibility(curriculum, courses, results) }
}

function isMandatoryDue(course) {
  return !course.removalApproved && (course.requiredThisTerm ?? !course.unavailableReason)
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

function courseAdditionMessage(selection, schedule, course) {
  const pending = approvalsService.courseSettlementMessage(selection, course._id)
  if (pending) return pending
  const saved = (schedule?.courses || []).map(assignment => selection.offerings.find(offering => String(offering._id) === String(assignment.courseOffering))?.course)
  if (saved.some(row => !row)) return 'Correct the unavailable saved course before adding another course.'
  if (saved.some(row => String(row._id) === String(course._id))) return ''
  const courses = [...saved, course]
  const total = courses.reduce((hours, row) => hours + row.creditHours, 0)
  const allowed = selection.allowance.allowedHours
  if (allowed == null) return 'The credit-hour allowance is unavailable.'
  if (total > 34) return 'The schedule cannot exceed 34 credit hours.'
  const needed = schedule?.bachelorProject?.season ? total : Math.max(0, total - allowed)
  const active = selection.allowance.increaseAllowed ? approvedHoursFor(courses, selection.approvals) : 0
  if (needed <= active) return ''
  if (!selection.allowance.increaseAllowed) return 'This student cannot receive extra hours.'
  return `${needed - active} extra hours needed. Request them and complete payment or confirm deferral before adding this course.`
}

function validateMandatoryPriority(selection, courses, { bachelor = false } = {}) {
  const selected = new Set(courses.map(course => String(course._id)))
  const mandatory = new Set(selection.mandatory.map(course => course.id))
  const missing = selection.mandatory.filter(course => isMandatoryDue(course) && !selected.has(course.id))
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

module.exports = { loadMandatorySelection, approvedHoursFor, validateMandatoryPriority, isMandatoryDue, courseAdditionMessage }
