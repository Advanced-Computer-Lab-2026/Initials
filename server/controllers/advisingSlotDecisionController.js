const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const SlotChangeRequest = require('../models/SlotChangeRequest')
const CourseOffering = require('../models/CourseOffering')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const { findOverlap } = require('../utils/groupRules')
const validator = require('../services/advisingScheduleValidation')
const Term = require('../models/Term')

const fields = { lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }
const idOf = value => String(value?._id ?? value)
const slotsOf = row => Object.values(fields).flatMap(field => (row[field] || []).map(idOf))
const problem = (message, status = 409) => Object.assign(new Error(message), { status })
const scope = (query, session) => session ? query.session(session) : query
function termIdOf(req) {
  const value = req.body?.termId || req.query.termId
  if (!mongoose.isObjectIdOrHexString(value)) throw problem('Select a valid academic term.', 400)
  return value
}
function sendError(error, res, next) {
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message, ...(error.validation ? { validation: error.validation } : {}) })
  next(error)
}
async function loadRequest(req, session) {
  const termId = termIdOf(req)
  if (!mongoose.isObjectIdOrHexString(req.params.requestId)) throw problem('Invalid slot-change request ID.', 400)
  const request = await scope(SlotChangeRequest.findOne({ _id: req.params.requestId, student: req.workflowStudent._id, term: termId }), session)
  if (!request) throw problem('Slot-change request not found for this student and term.', 404)
  if (request.status !== 'Pending') throw problem(`This request is ${request.status}. Only Pending requests can be decided.`)
  const schedule = await scope(StudentSchedule.findOne({ ...(request.schedule && { _id: request.schedule }), student: req.workflowStudent._id, term: termId }), session)
  if (!schedule || schedule.status !== 'Ready for Student Review') throw problem('Decisions require a completed schedule that is Ready for Student Review. Processed or reopened drafts cannot be changed here.')
  request.schedule ||= schedule._id
  request.originalSlot ||= request.currentSlot
  return { request, schedule }
}
async function loadAlternatives(req, session) {
  const { request, schedule } = await loadRequest(req, session)
  const assignment = schedule.courses.find(row => idOf(row.courseOffering) === idOf(request.courseOffering))
  const field = assignment && Object.values(fields).find(field => (assignment[field] || []).some(id => idOf(id) === idOf(request.originalSlot)))
  if (!field) throw problem('The original session is no longer assigned. Refresh the schedule before deciding this request.')
  const offering = await scope(CourseOffering.findOne({ _id: request.courseOffering, term: request.term, isPublished: true }).populate('course').populate('slots'), session).lean()
  if (!offering?.course) throw problem('This course offering is unavailable or unpublished.')
  const original = offering.slots.find(slot => idOf(slot) === idOf(request.originalSlot))
  if (!original || fields[original.type] !== field) throw problem('The original session has missing or inconsistent offering data.')
  const ids = [...new Set(schedule.courses.flatMap(slotsOf))]
  const savedSlots = await scope(Slot.find({ _id: { $in: ids } }), session).lean()
  if (savedSlots.length !== ids.length) throw problem('Some assigned sessions are missing. Return the schedule to Draft and correct them first.')
  const others = savedSlots.filter(slot => idOf(slot) !== idOf(original))
  const alternatives = offering.slots.filter(slot => slot && slot.type === original.type && !ids.includes(idOf(slot))).map(slot => ({
    id: idOf(slot), type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room,
    remainingCapacity: Math.max(0, slot.capacity - slot.assignedCount), conflict: Boolean(findOverlap([...others, slot])),
    requested: idOf(slot) === idOf(request.replacementSlot),
  }))
  return { request, schedule, assignment, field, offering, original, alternatives }
}
async function listRequests(req, res, next) {
  try {
    const term = termIdOf(req)
    const requests = await SlotChangeRequest.find({ student: req.workflowStudent._id, term })
      .populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } })
      .populate('currentSlot').populate('originalSlot').populate('replacementSlot').populate('approvedSlot').sort({ createdAt: -1 }).lean()
    return res.json({ requests: requests.map(request => ({ ...request, originalSlot: request.originalSlot || request.currentSlot })) })
  } catch (error) { sendError(error, res, next) }
}
async function getAlternatives(req, res, next) {
  try {
    const { alternatives, original } = await loadAlternatives(req)
    return res.json({ alternatives, original })
  } catch (error) { sendError(error, res, next) }
}
async function decideRequest(req, res, next) {
  const { decision, replacementSlotId } = req.body || {}
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ message: 'Choose approve or reject.' })
  if (req.body.responseNote !== undefined && typeof req.body.responseNote !== 'string') return res.status(400).json({ message: 'The optional response note must be text.' })
  const responseNote = (req.body.responseNote || '').trim() || (decision === 'approve' ? 'Slot changed' : '')
  if (responseNote.length > 2000) return res.status(400).json({ message: 'Keep the response note within 2000 characters.' })
  if (decision === 'approve' && !mongoose.isObjectIdOrHexString(replacementSlotId)) return res.status(400).json({ message: 'Choose the exact replacement session to approve.' })
  let session
  try {
    session = await mongoose.startSession()
    let request, schedule
    await session.withTransaction(async () => {
      const student = await Student.findOne({ _id: req.workflowStudent._id, role: 'student', studentType: 'Advising', isActive: true }).session(session).lean()
      if (!student) throw problem('The student is no longer active in advising.')
      const context = decision === 'approve' ? await loadAlternatives(req, session) : await loadRequest(req, session)
      ;({ request, schedule } = context)
      if (decision === 'approve') {
        const selected = context.alternatives.find(slot => slot.id === replacementSlotId.toLowerCase())
        if (!selected) throw problem('The replacement must be an unassigned session of the same type in the same course offering.', 400)
        if (selected.conflict) throw problem('The replacement overlaps another assigned session. Choose a different session.')
        const target = context.offering.slots.find(slot => idOf(slot) === selected.id)
        if (!Number.isInteger(target.capacity) || target.capacity < 1 || !Number.isInteger(target.assignedCount) || target.assignedCount < 0) throw problem('The replacement seat count is inconsistent. No changes were saved.')
        schedule.status = 'Draft'
        schedule.readyAt = undefined
        await schedule.save({ session })
        await WorkflowAction.create([{
          student: student._id, term: request.term, action: 'REVIEW_WITHDRAWN', reason: 'Slot changed',
          slotChangeRequest: request._id, originalSlot: request.originalSlot, replacementSlot: selected.id,
          performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
        const reserved = await Slot.updateOne({ _id: selected.id, assignedCount: { $gte: 0 }, $expr: { $lt: ['$assignedCount', '$capacity'] } }, { $inc: { assignedCount: 1 } }, { session })
        if (reserved.modifiedCount !== 1) throw problem('The replacement session is full. The original session and request were preserved.')
        const released = await Slot.updateOne({ _id: request.originalSlot, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session })
        if (released.modifiedCount !== 1) throw problem('The original seat count is inconsistent. No changes were saved.')
        context.assignment[context.field] = context.assignment[context.field].filter(id => idOf(id) !== idOf(request.originalSlot))
        context.assignment[context.field].push(selected.id)
        const term = await Term.findById(request.term).session(session).lean()
        if (!term) throw problem('The academic term is unavailable.')
        const validation = await validator.validateAdvisingSchedule(student, term, schedule, { session })
        if (!validation.valid) throw Object.assign(problem('The updated schedule has blocking validation issues. No changes were saved.'), { validation })
        request.approvedSlot = selected.id
        schedule.status = 'Ready for Student Review'
        schedule.readyAt = new Date()
      }
      schedule.requestRevision = (schedule.requestRevision || 0) + 1
      await schedule.save({ session })
      request.status = decision === 'approve' ? 'Approved' : 'Rejected'
      request.responseNote = responseNote
      request.decidedAt = new Date()
      request.decidedBy = { user: req.user._id, name: req.user.fullName, role: req.user.role }
      await request.save({ session })
      const remaining = await SlotChangeRequest.countDocuments({ student: student._id, term: request.term, status: { $in: ['Pending', 'pending'] } }).session(session)
      const performedBy = { name: req.user.fullName, role: req.user.role }
      await WorkflowAction.create([{
        student: student._id, term: request.term, action: decision === 'approve' ? 'SLOT_CHANGE_APPROVED' : 'SLOT_CHANGE_REJECTED',
        slotChangeRequest: request._id, originalSlot: request.originalSlot,
        ...(decision === 'approve' ? { replacementSlot: request.approvedSlot } : {}), responseNote, performedBy,
      }], { session })
      if (decision === 'approve') await WorkflowAction.create([{
        student: student._id, term: request.term, action: 'SENT_FOR_REVIEW', reason: 'Slot changed',
        slotChangeRequest: request._id, originalSlot: request.originalSlot, replacementSlot: request.approvedSlot, performedBy,
      }], { session })
      if (remaining) await WorkflowAction.create([{ student: student._id, term: request.term, action: 'SLOT_CHANGES_PENDING', performedBy }], { session })
    })
    await notifications.safeEmit('SLOT_CHANGE_DECIDED', { studentId: req.workflowStudent._id, dedupeKey: String(request._id), details: `${request.status}. ${responseNote}` });
    return res.json({ message: decision === 'approve' ? 'Request approved. The slot was changed and the schedule is ready for student review.' : 'Request rejected. The assigned sessions and seat counts are unchanged.', request, schedule })
  } catch (error) { sendError(error, res, next) }
  finally { if (session) await session.endSession() }
}

module.exports = { listRequests, getAlternatives, decideRequest }
