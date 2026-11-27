const mongoose = require('mongoose')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const { getLatestActions } = require('../services/studentWorkflow')
const { getWorkflowState } = require('../services/workflowStatus')
const { eligibleOtherCourses } = require('../services/eligibleCourseService')
const { validateMandatoryPriority, approvedHoursFor, courseAdditionMessage } = require('../services/mandatorySelectionService')
const { validateBachelorCourses, extraHoursFor } = require('../services/bachelorProjectService')

const conflict = message => Object.assign(new Error(message), { status: 409 })
const { lockNormalPlan } = require('../services/normalBachelorPlan')

async function changeOptionalCourse(req, res, next) {
  try {
    const removing = req.method === 'DELETE'
    const offeringId = removing ? req.params.offeringId : req.body?.offeringId
    if (!mongoose.isObjectIdOrHexString(offeringId)) return res.status(400).json({ message: 'Select a valid course offering.' })
    const id = offeringId.toLowerCase()
    const student = req.draftStudent
    const term = req.mandatoryTerm
    const selection = req.mandatorySelection
    const offering = selection.offerings.find(row => String(row._id) === id)
    if (!offering?.course) return res.status(404).json({ message: 'This course offering is not available in the selected term.' })
    // Read the current approved-removal decisions on every request through loadSelection.
    if (selection.mandatory.some(course => course.id === String(offering.course._id))) {
      return res.status(409).json({ message: 'This is a required course. Manage it in Required courses above.' })
    }
    const latest = (await getLatestActions([student._id], term._id)).get(String(student._id))
    if (!['Not Started', 'Draft', 'Reopened'].includes(getWorkflowState('Advising', latest?.action).status)) {
      return res.status(409).json({ message: 'Reopen this schedule before changing its courses.' })
    }

    const session = await mongoose.startSession()
    let schedule
    try {
      await session.withTransaction(async () => {
        await lockNormalPlan(student, session)
        schedule = await StudentSchedule.findOne({ student: student._id, term: term._id }).session(session)
        if (!schedule || schedule.status !== 'Draft') throw conflict('Create or reopen a draft before changing its courses.')
        const existing = schedule.courses.find(course => String(course.courseOffering) === id)
        if (removing && !existing) throw Object.assign(new Error('This course is not selected in the draft.'), { status: 404 })
        if (!removing && existing) throw conflict('This course is already in the draft.')
        const bachelor = Boolean(schedule.bachelorProject?.season)

        if (!removing) {
          const pendingPayment = student.studentType === 'Advising' ? courseAdditionMessage(selection, schedule, offering.course) : ''
          if (pendingPayment) throw conflict(pendingPayment)
          if (!eligibleOtherCourses(student, term, selection, schedule).some(course => course.offeringId === id)) {
            throw conflict('This course is no longer eligible. Refresh the list to check its prerequisites, semester and published offering.')
          }
          const courses = schedule.courses.map(course => selection.offerings.find(row => String(row._id) === String(course.courseOffering))?.course)
          if (courses.some(course => !course)) throw conflict('A saved course has missing data. Resolve it before adding another course.')
          courses.push(offering.course)
          const issue = validateMandatoryPriority(selection, courses, { bachelor }) || (bachelor && validateBachelorCourses(courses))
          if (issue) throw conflict(issue)
          if (bachelor && !selection.allowance.increaseAllowed) throw conflict('This student cannot receive the extra hours required for courses alongside the bachelor project.')
          schedule.courses.push({ courseOffering: offering._id, creditHours: offering.course.creditHours, lectureSlots: [], tutorialSlots: [], labSlots: [] })
        } else {
          // Removal must remain possible even when the course is no longer academically eligible.
          const slots = [...new Set([...(existing.lectureSlots || []), ...(existing.tutorialSlots || []), ...(existing.labSlots || [])].map(String))]
          if (slots.length) await Slot.updateMany({ _id: { $in: slots }, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session })
          schedule.courses = schedule.courses.filter(course => String(course.courseOffering) !== id)
        }

        schedule.totalCreditHours = schedule.courses.reduce((total, course) => total + course.creditHours, 0)
        const snapshots = schedule.courses.map(assignment => ({
          _id: selection.offerings.find(row => String(row._id) === String(assignment.courseOffering))?.course?._id,
          creditHours: assignment.creditHours,
        }))
        if (bachelor) schedule.extraHours = extraHoursFor(snapshots)
        else {
          const extra = selection.allowance.allowedHours === null ? 0 : Math.max(0, schedule.totalCreditHours - selection.allowance.allowedHours)
          const approved = selection.allowance.increaseAllowed && approvedHoursFor(snapshots, selection.approvals) >= extra
          schedule.extraHours = { total: extra, approvalStatus: extra ? (approved ? 'Approved' : 'Pending') : 'Not Required', paymentStatus: extra ? (approved ? 'Pending' : 'Awaiting Approval') : 'Not Required' }
        }
        await schedule.save({ session })
        await WorkflowAction.create([{
          student: student._id, term: term._id, action: 'DRAFT_SAVED',
          performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
      })
    } finally { await session.endSession() }
    return res.status(removing ? 200 : 201).json({ message: `${offering.course.courseCode} ${removing ? 'removed from' : 'added to'} the draft.`, schedule })
  } catch (error) {
    if ([404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message })
    next(error)
  }
}

module.exports = { changeOptionalCourse }
