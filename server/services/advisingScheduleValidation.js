const CourseOffering = require('../models/CourseOffering')
const CourseResult = require('../models/CourseResult')
const { Slot } = require('../models/Slot')
const selectionService = require('./mandatorySelectionService')
const dependencyService = require('./advisingWorkflowDependencies')
const { requiredSessionsOf, findOverlap } = require('../utils/groupRules')
const { offeringMatchesStudent, bachelorSemesterProblem } = require('./normalBachelorPlan')
const { validateBachelorCourses } = require('./bachelorProjectService')
const { calculateAllowance } = require('./advisingEligibility')
const { settlementMessage } = require('./advisingApprovals')

const idOf = value => String(value?._id ?? value)
const fields = { lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }

// Pure collector: report every issue, not just the first failed check.
function collectScheduleIssues({ student, term, schedule, selection, slots, dependencies = {}, academicIssue }) {
  const issues = []
  const add = (code, message, details = {}, blocksReady = true) => issues.push({ code, message, blocksReady, blocksProcessing: true, ...details })
  const assignments = schedule.courses || []
  const selectedOfferings = new Set(assignments.map(row => idOf(row.courseOffering)))
  const slotMap = new Map(slots.map(slot => [idOf(slot), slot]))
  const selectedCourseIds = new Set()
  const seenSlotIds = new Set()
  const assignedSlots = []
  const selectedCourses = []
  let totalCreditHours = 0
  if (academicIssue) add('ACADEMIC_RECORDS', academicIssue)
  if (!assignments.length && !schedule.bachelorProject?.season) add('NO_COURSES', 'Select courses before sharing this schedule.')
  for (const required of selection.mandatory || []) {
    if (selectionService.isMandatoryDue(required) && !selectedOfferings.has(idOf(required.offeringId))) {
      add('MISSING_MANDATORY', `${required.code}: required course is missing.${required.unavailableReason ? ` ${required.unavailableReason}` : ''}`, { courseId: required.id })
    }
  }
  for (const assignment of assignments) {
    const offeringId = idOf(assignment.courseOffering)
    const offering = selection.offerings.find(row => idOf(row) === offeringId)
    const course = offering?.course
    const details = { courseOfferingId: offeringId }
    if (!course) {
      add('MISSING_OFFERING', 'A selected course offering or catalogue course is unavailable in this term.', details)
    } else {
      const label = course.courseCode || course.name
      if (selectedCourseIds.has(idOf(course))) add('DUPLICATE_COURSE', `${label}: the course is selected more than once.`, details)
      selectedCourseIds.add(idOf(course))
      selectedCourses.push(course)
      if (!offering.isPublished) add('UNPUBLISHED_OFFERING', `${label}: the offering is not published.`, details)
      if (idOf(offering.term) !== idOf(term)) add('WRONG_TERM', `${label}: the offering belongs to another term.`, details)
      if (!(course.offeringSeason || []).includes(term.season)) add('WRONG_SEASON', `${label}: the course is not offered in ${term.season}.`, details)
      if (!offeringMatchesStudent(offering, student)) add('SEMESTER_ELIGIBILITY', `${label}: the course is not eligible for this student's major and semester parity.`, details)
      if (selection.completed.has(idOf(course))) add('COMPLETED_COURSE', `${label}: this course is already completed.`, details)
      if (!Array.isArray(course.prerequisites) || course.prerequisites.some(id => !selection.completed.has(idOf(id)))) add('PREREQUISITES', `${label}: prerequisites are incomplete or missing from the catalogue.`, details)
      if (!Number.isFinite(course.creditHours) || course.creditHours <= 0) add('INVALID_CREDITS', `${label}: catalogue credit hours are invalid.`, details)
      else {
        totalCreditHours += course.creditHours
        if (assignment.creditHours !== course.creditHours) add('STALE_CREDITS', `${label}: saved credit hours differ from the catalogue. Save the course selection again.`, details)
      }
      const catalogueSlots = (offering.slots || []).map(id => slotMap.get(idOf(id))).filter(Boolean)
      const required = requiredSessionsOf(catalogueSlots, course)
      if (!Object.values(required).some(count => count > 0)) add('NO_OFFERED_SLOTS', `${label}: required session information is missing.`, details)
      for (const [type, field] of Object.entries(fields)) {
        if ((assignment[field] || []).length !== required[type]) add('REQUIRED_SLOTS', `${label}: assign ${required[type]} ${type} session(s); ${(assignment[field] || []).length} selected.`, { ...details, slotType: type })
      }
    }
    for (const [type, field] of Object.entries(fields)) {
      for (const slotId of assignment[field] || []) {
        const key = idOf(slotId)
        if (seenSlotIds.has(key)) add('DUPLICATE_SLOT', 'The same session is assigned more than once.', { ...details, slotIds: [key] })
        seenSlotIds.add(key)
        const slot = slotMap.get(key)
        if (!slot) { add('MISSING_SLOT', 'An assigned session no longer exists.', { ...details, slotIds: [key] }); continue }
        if (offering && !(offering.slots || []).some(id => idOf(id) === key)) add('WRONG_SLOT_OFFERING', 'An assigned session belongs to another course offering.', { ...details, slotIds: [key] })
        if (slot.type !== type) add('WRONG_SLOT_TYPE', `An assigned ${type} session has a different session type.`, { ...details, slotIds: [key] })
        if (!Number.isInteger(slot.capacity) || slot.capacity < 1 || !Number.isInteger(slot.assignedCount) || slot.assignedCount < 1 || slot.assignedCount > slot.capacity) add('CAPACITY', 'An assigned session is over capacity or its reserved-seat count is inconsistent.', { ...details, slotIds: [key] })
        if (!['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'].includes(slot.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.startTime >= slot.endTime) add('INVALID_SLOT_TIME', 'An assigned session has an invalid day or time.', { ...details, slotIds: [key] })
        if (!assignedSlots.some(row => idOf(row) === key)) assignedSlots.push(slot)
      }
    }
  }
  for (let i = 0; i < assignedSlots.length; i++) {
    for (let j = i + 1; j < assignedSlots.length; j++) {
      if (findOverlap([assignedSlots[i], assignedSlots[j]])) add('TIMETABLE_CLASH', `Assigned sessions overlap on ${assignedSlots[i].day}.`, { slotIds: [idOf(assignedSlots[i]), idOf(assignedSlots[j])] })
    }
  }
  if (schedule.totalCreditHours !== totalCreditHours) add('CREDIT_TOTAL', 'Saved credit-hour totals are out of date. Save the course selection again.')
  const allowedHours = selection.allowance.allowedHours
  const approvedHours = selection.allowance.increaseAllowed ? selectionService.approvedHoursFor(selectedCourses, selection.approvals || []) : 0
  if (allowedHours === null) add('UNKNOWN_ALLOWANCE', 'A valid GPA and semester are required to calculate allowed credit hours.')
  else if (totalCreditHours > Math.min(34, allowedHours + approvedHours)) add('CREDIT_ALLOWANCE', `Selected ${totalCreditHours} hours; allowed ${allowedHours}, with ${approvedHours} approved extra hours (34-hour maximum).`)
  const bachelor = Boolean(schedule.bachelorProject?.season)
  if (bachelor) {
    const problem = validateBachelorCourses(selectedCourses)
    if (problem) add('BACHELOR_COURSES', problem)
    if (bachelorSemesterProblem(student) || selection.bachelorEligibility?.eligible !== true) add('BACHELOR_ELIGIBILITY', bachelorSemesterProblem(student) || selection.bachelorEligibility?.reason || 'Bachelor-project eligibility must be confirmed.')
    if (!['Winter', 'Spring'].includes(term.season) || schedule.bachelorProject.season !== term.season) add('BACHELOR_SEASON', 'The bachelor project must match a Winter or Spring term.')
  }
  const extraHours = bachelor ? totalCreditHours : allowedHours === null ? 0 : Math.max(0, totalCreditHours - allowedHours)
  const unsettledExtraHours = selection.unsettledExtraHours || []
  for (const request of unsettledExtraHours) add('PAYMENT_CHOICE', settlementMessage(request), {}, false)
  if (extraHours > 0) {
    const settledHours = selectionService.approvedHoursFor(selectedCourses, (selection.approvals || []).filter(approval => approval.activatedAt))
    const pendingHours = selectionService.approvedHoursFor(selectedCourses, unsettledExtraHours.map(request => ({ hours: request.totalHours, courses: request.courses.map(row => row.course) })))
    if (!selection.allowance.increaseAllowed || approvedHours + pendingHours < extraHours) add('EXTRA_APPROVAL', `${extraHours} extra hours require approved, course-specific coverage before processing.`, {}, false)
    if (settledHours < extraHours && !unsettledExtraHours.length && !['Paid', 'Deferred'].includes(schedule.extraHours?.paymentStatus)) add('PAYMENT_CHOICE', 'Waiting for the student to complete payment or confirm deferral.', {}, false)
    if (schedule.extraHours?.total !== extraHours) add('EXTRA_HOURS_CHANGED', 'The saved extra-hour amount no longer matches the selected courses. Recalculate approval and payment before processing.', {}, false)
  }
  if (dependencies.pendingSlotRequests > 0) add('PENDING_SLOT_REQUESTS', `${dependencies.pendingSlotRequests} slot-change request(s) are Pending. Resolve or withdraw them before processing.`, {}, false)
  if (dependencies.pendingApprovals > 0) add('PENDING_APPROVALS', `${dependencies.pendingApprovals} approval request(s) remain unresolved.`, {}, false)
  const deferredCourses = (selection.mandatory || []).filter(course => !course.removalApproved && !selectionService.isMandatoryDue(course)).map(course => ({ id: course.id, code: course.code, reason: course.unavailableReason, waitingFor: course.waitingFor || [] }))
  return { issues, deferredCourses, valid: !issues.some(issue => issue.blocksReady), processable: issues.length === 0, totalCreditHours, allowedHours, approvedExtraHours: approvedHours, extraHours }
}

async function validateAdvisingSchedule(student, term, schedule, { session } = {}) {
  const scope = query => session ? query.session(session) : query
  let selection, academicIssue
  try { selection = await selectionService.loadMandatorySelection(student, term._id, { session, term }) }
  catch (error) {
    if (!error.academicError) throw error
    academicIssue = error.message
    const offerings = await scope(CourseOffering.find({ term: term._id }).populate('course')).lean()
    const results = await scope(CourseResult.find({ student: student._id })).lean()
    selection = { mandatory: [], offerings, completed: new Set(results.filter(row => row.countsTowardCompletion && ['passed', 'exempt'].includes(row.outcome)).map(row => idOf(row.course))), approvals: [], allowance: calculateAllowance(student) }
  }
  const ids = [...new Set([...(schedule.courses || []).flatMap(row => Object.values(fields).flatMap(field => row[field] || [])), ...selection.offerings.flatMap(row => row.slots || [])].map(idOf))]
  const slots = await scope(Slot.find({ _id: { $in: ids } })).lean()
  const dependencies = await dependencyService.loadDependencies(student, term._id, { session })
  return collectScheduleIssues({ student, term, schedule, selection, slots, dependencies, academicIssue })
}

module.exports = { collectScheduleIssues, validateAdvisingSchedule }
