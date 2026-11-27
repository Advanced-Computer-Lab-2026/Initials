const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose')
const StudentSchedule = require('../models/StudentSchedule')
const CourseOffering = require('../models/CourseOffering')
const SlotChangeRequest = require('../models/SlotChangeRequest')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const { findOverlap } = require('../utils/groupRules')

const error = (message, status = 409) => Object.assign(new Error(message), { status })
const slotsOf = row => [...(row.lectureSlots || []), ...(row.tutorialSlots || []), ...(row.labSlots || [])].map(String)
function requireAdvisingStudent(req, res, next) {
  if (req.user.role !== 'student' || req.user.studentType !== 'Advising') return res.status(403).json({ message: 'Only advising students may submit their own review requests.' })
  res.set('Cache-Control', 'private, no-store')
  next()
}
function termOf(req) {
  const value = req.body?.termId || req.query.termId
  if (!mongoose.isObjectIdOrHexString(value)) throw error('Select a valid academic term.', 400)
  return value
}
async function loadReadySchedule(req, session = null) {
  const schedule = await StudentSchedule.findOne({ student: req.user._id, term: termOf(req) }).session(session)
  if (!schedule) throw error('Your schedule is not available.', 404)
  if (schedule.status !== 'Ready for Student Review') throw error('Slot-change requests are available only while your completed schedule is ready for review, before processing.')
  return schedule
}
async function loadOptions(req, session) {
  const schedule = await loadReadySchedule(req, session)
  const originalSlotId = req.body?.originalSlotId || req.query.originalSlotId
  if (!mongoose.isObjectIdOrHexString(originalSlotId)) throw error('Select a valid assigned session.', 400)
  const assignment = schedule.courses.find(row => slotsOf(row).includes(originalSlotId.toLowerCase()))
  if (!assignment) throw error('This session is not part of your schedule.', 400)
  const offering = await CourseOffering.findOne({ _id: assignment.courseOffering, term: schedule.term, isPublished: true }).populate('slots').session(session || null).lean()
  if (!offering) throw error('This course offering is no longer published.')
  const original = offering.slots.find(slot => String(slot?._id) === originalSlotId.toLowerCase())
  if (!original) throw error('The original session is unavailable.')
  const selectedIds = schedule.courses.flatMap(slotsOf)
  const otherSlots = await Slot.find({ _id: { $in: selectedIds.filter(id => id !== originalSlotId.toLowerCase()) } }).session(session || null).lean()
  const options = offering.slots.filter(slot => slot && slot.type === original.type && !selectedIds.includes(String(slot._id))).map(slot => ({
    id: String(slot._id), day: slot.day, startTime: slot.startTime, endTime: slot.endTime, type: slot.type, groupNumber: slot.groupNumber,
    remainingCapacity: Math.max(0, slot.capacity - slot.assignedCount),
    conflict: Boolean(findOverlap([...otherSlots, slot])),
  }))
  return { schedule, assignment, original, options }
}
function sendError(err, res, next) {
  if (err.code === 11000) return res.status(409).json({ message: 'A Pending request already exists for this session.' })
  if ([400, 404, 409].includes(err.status)) return res.status(err.status).json({ message: err.message })
  next(err)
}
async function getRequests(req, res, next) {
  try {
    const term = termOf(req)
    const requests = await SlotChangeRequest.find({ student: req.user._id, term }).populate('approvedSlot').populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } }).sort({ createdAt: -1 }).lean()
    return res.json({ requests })
  } catch (err) { sendError(err, res, next) }
}
async function getOptions(req, res, next) {
  try { return res.json({ options: (await loadOptions(req)).options }) }
  catch (err) { sendError(err, res, next) }
}
function submitRequest(req, res, next) {
  return submitSlotRequest(req, res, next, false)
}
async function submitSlotRequest(req, res, next, preferenceOnly) {
  const replacementSlotId = req.body?.replacementSlotId
  if (!preferenceOnly && !mongoose.isObjectIdOrHexString(replacementSlotId)) return res.status(400).json({ message: 'Choose a valid replacement session.' })
  let session
  try {
    session = await mongoose.startSession()
    let request
    await session.withTransaction(async () => {
      const { schedule, assignment, original, options } = await loadOptions(req, session)
      if (preferenceOnly && (String(assignment.courseOffering) !== req.body.courseOfferingId || original.type !== req.body.componentType)) throw error('The slot does not match the selected course and component.', 400)
      const selected = !preferenceOnly && options.find(slot => slot.id === replacementSlotId.toLowerCase())
      if (!preferenceOnly && (!selected || selected.conflict || selected.remainingCapacity < 1)) throw error('Choose an available replacement of the same type that does not overlap your other sessions.')
      schedule.requestRevision = (schedule.requestRevision || 0) + 1
      await schedule.save({ session })
      ;[request] = await SlotChangeRequest.create([{
        student: req.user._id, term: schedule.term, schedule: schedule._id, courseOffering: assignment.courseOffering,
        originalSlot: original._id, currentSlot: original._id, componentType: original.type,
        ...(preferenceOnly ? { preferenceNote: req.body.preferenceNote } : { replacementSlot: selected.id }), status: 'Pending',
      }], { session })
      await WorkflowAction.create([{
        student: req.user._id, term: schedule.term, action: 'CHANGE_REQUESTED',
        performedBy: { name: req.user.fullName, role: req.user.role },
      }], { session })
    })
    await notifications.safeEmit('SLOT_CHANGE_SUBMITTED', { studentId: req.user._id, dedupeKey: String(request._id) });
    return res.status(201).json({ message: 'Slot-change request submitted. Your assigned session stays unchanged until approval.', request })
  } catch (err) { sendError(err, res, next) }
  finally { if (session) await session.endSession() }
}
async function withdrawRequest(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.requestId)) return res.status(400).json({ message: 'Invalid request ID.' })
  let session
  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      const schedule = await loadReadySchedule(req, session)
      const request = await SlotChangeRequest.findOne({ _id: req.params.requestId, student: req.user._id, term: schedule.term, status: 'Pending' }).session(session)
      if (!request) throw error('Pending request not found.', 404)
      schedule.requestRevision = (schedule.requestRevision || 0) + 1
      await schedule.save({ session })
      request.schedule ||= schedule._id
      request.originalSlot ||= request.currentSlot
      request.status = 'Withdrawn'
      await request.save({ session })
      const remaining = await SlotChangeRequest.countDocuments({ student: req.user._id, term: schedule.term, status: 'Pending' }).session(session)
      if (!remaining) await WorkflowAction.create([{
        student: req.user._id, term: schedule.term, action: 'SENT_FOR_REVIEW', performedBy: { name: req.user.fullName, role: req.user.role },
      }], { session })
    })
    await notifications.safeEmit('SLOT_CHANGE_WITHDRAWN', { studentId: req.user._id, dedupeKey: req.params.requestId });
    return res.json({ message: 'Slot-change request withdrawn.' })
  } catch (err) { sendError(err, res, next) }
  finally { if (session) await session.endSession() }
}

module.exports = { requireAdvisingStudent, getRequests, getOptions, submitRequest, submitSlotRequest, withdrawRequest }
