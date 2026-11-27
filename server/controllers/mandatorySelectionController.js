const mongoose = require('mongoose')
const Term = require('../models/Term')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const { getLatestActions } = require('../services/studentWorkflow')
const { getWorkflowState } = require('../services/workflowStatus')
const mandatorySelectionService = require('../services/mandatorySelectionService')
const { approvedHoursFor, validateMandatoryPriority, isMandatoryDue, courseAdditionMessage } = mandatorySelectionService
const { courseCategory, validateBachelorCourses, extraHoursFor, offeringProblem } = require('../services/bachelorProjectService')
const { eligibleOtherCourses } = require('../services/eligibleCourseService')
const { normalBachelorPlan } = require('../services/normalBachelorPlan')
const { courseSettlementMessage } = require('../services/advisingApprovals')

async function loadSelection(req, res, next) {
  try {
    const termId = req.body?.termId || req.query.termId
    if (!mongoose.isObjectIdOrHexString(termId)) return res.status(400).json({ message: 'Select a valid academic term.' })
    const term = await Term.findById(termId).lean()
    if (!term) return res.status(404).json({ message: 'Academic term not found.' })
    req.mandatoryTerm = term
    req.mandatorySelection = await mandatorySelectionService.loadMandatorySelection(req.draftStudent, term._id, { term })
    next()
  } catch (error) {
    if (error.academicError) return res.status(409).json({ message: error.message })
    next(error)
  }
}

async function getMandatorySelection(req, res, next) {
  try {
    const schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: req.mandatoryTerm._id }).lean()
    const selection = req.mandatorySelection
    const selectedOfferings = selection.offerings.filter(offering => offering.course && schedule?.courses.some(course => String(course.courseOffering) === String(offering._id)))
    return res.json({
      candidates: selection.mandatory.map(course => ({ ...course, settlementMessage: courseSettlementMessage(selection, course.id), selectionMessage: course.offeringId ? courseAdditionMessage(selection, schedule, selection.offerings.find(offering => String(offering._id) === String(course.offeringId)).course) : '' })), schedule,
      allowedHours: selection.allowance.allowedHours,
      extraHoursAllowed: selection.allowance.increaseAllowed === true,
      creditApprovals: selection.allowance.increaseAllowed ? selection.approvals : [],
      otherCourses: selectedOfferings.filter(offering => !selection.mandatory.some(course => course.id === String(offering.course._id))).map(offering => ({ id: String(offering.course._id), creditHours: offering.course.creditHours })),
      approvedExtraHours: selection.allowance.increaseAllowed ? approvedHoursFor(selectedOfferings.map(offering => offering.course), selection.approvals) : 0,
    })
  } catch (error) { next(error) }
}

async function saveMandatorySelection(req, res, next) {
  try {
    const ids = req.body.offeringIds
    if (!Array.isArray(ids) || !ids.every(id => mongoose.isObjectIdOrHexString(id)) || new Set(ids.map(id => id.toLowerCase())).size !== ids.length) {
      return res.status(400).json({ message: 'Select distinct valid mandatory offerings.' })
    }
    const selection = req.mandatorySelection
    const available = selection.mandatory.filter(course => !course.unavailableReason)
    if (ids.some(id => !available.some(course => String(course.offeringId) === id))) return res.status(400).json({ message: 'Only available mandatory courses may be selected here.' })
    const latest = (await getLatestActions([req.draftStudent._id], req.mandatoryTerm._id)).get(String(req.draftStudent._id))
    const status = getWorkflowState('Advising', latest?.action).status
    if (!['Not Started', 'Draft', 'Reopened'].includes(status)) return res.status(409).json({ message: 'Reopen the schedule before editing its mandatory courses.' })

    const session = await mongoose.startSession()
    let schedule
    try {
      await session.withTransaction(async () => {
        schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: req.mandatoryTerm._id }).session(session)
        if (!schedule || schedule.status !== 'Draft') throw Object.assign(new Error('Create an editable draft before selecting courses.'), { status: 409 })
        const mandatoryOfferingIds = new Set(selection.mandatory.filter(course => course.offeringId).map(course => String(course.offeringId)))
        const retained = schedule.courses.filter(course => !mandatoryOfferingIds.has(String(course.courseOffering)) || ids.includes(String(course.courseOffering)))
        const existingIds = new Set(retained.map(course => String(course.courseOffering)))
        const additions = ids.filter(id => !existingIds.has(id)).map(id => {
          const offering = selection.offerings.find(offering => String(offering._id) === id)
          const pendingPayment = courseAdditionMessage(selection, schedule, offering.course)
          if (pendingPayment) throw Object.assign(new Error(pendingPayment), { status: 409 })
          return { courseOffering: offering._id, creditHours: offering.course.creditHours, lectureSlots: [], tutorialSlots: [], labSlots: [] }
        })
        const assignments = [...retained, ...additions]
        const courses = assignments.map(assignment => selection.offerings.find(offering => String(offering._id) === String(assignment.courseOffering))?.course)
        if (courses.some(course => !course)) throw Object.assign(new Error('A saved course is no longer published in this term. Resolve it before changing the draft.'), { status: 409 })
        for (const assignment of assignments) {
          const offering = selection.offerings.find(offering => String(offering._id) === String(assignment.courseOffering))
          // General drafts may contain electives; bachelor category limits are checked separately below.
          const problem = offeringProblem({ ...offering, course: { ...offering.course, courseType: 'core' } }, req.draftStudent, selection.completed)
          if (problem) throw Object.assign(new Error(`${offering.course.courseCode}: ${problem}`), { status: 409 })
        }
        assignments.forEach((assignment, index) => { assignment.creditHours = courses[index].creditHours })
        const bachelor = Boolean(schedule.bachelorProject?.season)
        const issue = validateMandatoryPriority(selection, courses, { bachelor }) || (bachelor && validateBachelorCourses(courses))
        if (issue) throw Object.assign(new Error(issue), { status: 409 })

        const kept = new Set(assignments.map(course => String(course.courseOffering)))
        const removed = schedule.courses.filter(course => !kept.has(String(course.courseOffering)))
        const leaving = removed.flatMap(course => [...course.lectureSlots, ...course.tutorialSlots, ...course.labSlots])
        if (leaving.length) await Slot.updateMany({ _id: { $in: leaving }, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session })
        schedule.courses = assignments
        schedule.totalCreditHours = courses.reduce((total, course) => total + course.creditHours, 0)
        if (additions.length || removed.length || !bachelor) {
          if (bachelor) schedule.extraHours = extraHoursFor(courses)
          else {
            const extra = Math.max(0, schedule.totalCreditHours - selection.allowance.allowedHours)
            const active = selection.allowance.increaseAllowed && approvedHoursFor(courses, selection.approvals) >= extra
            schedule.extraHours = { total: extra, approvalStatus: extra ? (active ? 'Approved' : 'Pending') : 'Not Required', paymentStatus: extra ? (active ? 'Pending' : 'Awaiting Approval') : 'Not Required' }
          }
        }
        await schedule.save({ session })
        await WorkflowAction.create([{
          student: req.draftStudent._id, term: req.mandatoryTerm._id, action: 'DRAFT_SAVED', performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
      })
    } finally { await session.endSession() }
    return res.json({ message: 'Mandatory courses saved to the draft.', schedule })
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message })
    next(error)
  }
}

async function getEligibleCourses(req, res, next) {
  try {
    const schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: req.mandatoryTerm._id }).lean()
    const selection = req.mandatorySelection
    const latest = (await getLatestActions([req.draftStudent._id], req.mandatoryTerm._id)).get(String(req.draftStudent._id))
    const status = getWorkflowState('Advising', latest?.action).status
    const mandatory = new Set(selection.mandatory.map(course => course.id))
    const selectedCourses = (schedule?.courses || []).map(assignment => {
      const course = selection.offerings.find(row => String(row._id) === String(assignment.courseOffering))?.course
      return { offeringId: String(assignment.courseOffering), courseId: course ? String(course._id) : null,
        code: course?.courseCode || course?.code || 'Unavailable course', name: course?.name || 'Ask the coordinator to restore this course reference.',
        creditHours: assignment.creditHours, bachelorCategory: course ? courseCategory(course) : null,
        removable: Boolean(course) && !mandatory.has(String(course._id)) }
    })
    const selectedIds = new Set(selectedCourses.map(course => course.courseId))
    return res.json({
      term: { id: req.mandatoryTerm._id, season: req.mandatoryTerm.season, academicYear: req.mandatoryTerm.academicYear },
      studentType: req.draftStudent.studentType,
      normalPlan: normalBachelorPlan(req.draftStudent),
      courses: eligibleOtherCourses(req.draftStudent, req.mandatoryTerm, selection, schedule).map(course => ({ ...course, settlementMessage: courseSettlementMessage(selection, course.courseId), selectionMessage: req.draftStudent.studentType === 'Advising' ? courseAdditionMessage(selection, schedule, selection.offerings.find(offering => String(offering._id) === course.offeringId).course) : '' })),
      selectedCourses: selectedCourses.filter(course => !mandatory.has(course.courseId)),
      selectedAllCourses: selectedCourses.map(course => ({ id: course.courseId, creditHours: course.creditHours, bachelorCategory: course.bachelorCategory })),
      allowedHours: selection.allowance.allowedHours,
      creditApprovals: selection.allowance.increaseAllowed ? selection.approvals : [],
      extraHoursAllowed: selection.allowance.increaseAllowed === true,
      missingMandatory: selection.mandatory.filter(course => isMandatoryDue(course) && !selectedIds.has(course.id)).length,
      canEdit: schedule?.status === 'Draft' && ['Not Started', 'Draft', 'Reopened'].includes(status),
      hasDraft: Boolean(schedule), hasBachelorProject: Boolean(schedule?.bachelorProject?.season),
    })
  } catch (error) { next(error) }
}

module.exports = { loadSelection, getMandatorySelection, saveMandatorySelection, getEligibleCourses }
