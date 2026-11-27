const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const Term = require('../models/Term')
const SlotChangeRequest = require('../models/SlotChangeRequest')
const validator = require('../services/advisingScheduleValidation')

const { recordScheduleAction } = require('../services/scheduleHistory')

const conflict = message => Object.assign(new Error(message), { status: 409 })
async function loadWorkflowStudent(req, res, next) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.studentId)) return res.status(400).json({ message: 'Invalid student ID.' })
    req.workflowStudent = await Student.findOne({ _id: req.params.studentId, role: 'student', studentType: 'Advising', isActive: true }).lean()
    if (!req.workflowStudent) return res.status(404).json({ message: 'Active advising student not found.' })
    res.set('Cache-Control', 'private, no-store')
    next()
  } catch (error) { next(error) }
}

async function loadContext(req, session) {
  const termId = req.body?.termId || req.query.termId
  if (!mongoose.isObjectIdOrHexString(termId)) throw Object.assign(new Error('Select a valid academic term.'), { status: 400 })
  const scope = query => session ? query.session(session) : query
  const term = await scope(Term.findById(termId)).lean()
  if (!term) throw Object.assign(new Error('Academic term not found.'), { status: 404 })
  const schedule = await scope(StudentSchedule.findOne({ student: req.workflowStudent._id, term: term._id }))
  if (!schedule) throw Object.assign(new Error('Create a draft for this term first.'), { status: 404 })
  const student = session ? await scope(Student.findOne({ _id: req.workflowStudent._id, role: 'student', studentType: 'Advising', isActive: true })).lean() : req.workflowStudent
  if (!student) throw conflict('The student is no longer active in advising.')
  return { student, term, schedule }
}

function sendError(error, res, next) {
  if (['CONFLICT', 'ALREADY_PROCESSED', 'NOT_PROCESSED'].includes(error.code)) return res.status(409).json({ message: error.message })
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message, ...(error.validation ? { validation: error.validation } : {}) })
  next(error)
}

async function getValidation(req, res, next) {
  try {
    const { student, term, schedule } = await loadContext(req)
    const validation = await validator.validateAdvisingSchedule(student, term, schedule)
    return res.json({
      validation, status: schedule.status, scheduleUpdatedAt: schedule.updatedAt,
      canMarkReady: schedule.status === 'Draft' && validation.valid,
      canProcess: schedule.status === 'Ready for Student Review' && validation.processable,
      canReopen: schedule.status === 'Processed',
      canReturnToDraft: ['Draft', 'Ready for Student Review'].includes(schedule.status),
    })
  } catch (error) { sendError(error, res, next) }
}

async function transition(req, res, next) {
  const action = req.params.workflowAction
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  const returnsToDraft = ['reopen', 'return-to-draft'].includes(action)
  if (returnsToDraft && (!reason || reason.length > 2000)) return res.status(400).json({ message: 'Provide a reason between 1 and 2000 characters for returning this schedule to Draft.' })
  let session
  try {
    session = await mongoose.startSession()
    let schedule, validation
    await session.withTransaction(async () => {
      const context = await loadContext(req, session)
      schedule = context.schedule
      if (req.body?.expectedUpdatedAt && new Date(req.body.expectedUpdatedAt).getTime() !== new Date(schedule.updatedAt).getTime()) throw conflict('This schedule changed since validation. Refresh the issues before continuing.')
      const expected = { ready: ['Draft'], process: ['Ready for Student Review'], reopen: ['Processed'], 'return-to-draft': ['Draft', 'Ready for Student Review'] }[action]
      if (!expected.includes(schedule.status)) throw conflict(`This action requires ${expected.join(' or ')} status. Reload its current status.`)
      if (!returnsToDraft) {
        validation = await validator.validateAdvisingSchedule(context.student, context.term, schedule, { session })
        if (!(action === 'ready' ? validation.valid : validation.processable)) {
          throw Object.assign(conflict('Resolve the blocking validation issues before continuing.'), { validation })
        }
      }
      schedule.scheduleType = 'Advising'
      if (action === 'ready') {
        schedule.status = 'Ready for Student Review'
        schedule.readyAt = new Date()
      } else if (action === 'process') {
        schedule.status = 'Processed'
        schedule.processedAt = new Date()
      } else {
        if (action === 'return-to-draft') {
          await SlotChangeRequest.updateMany({ student: context.student._id, term: context.term._id, status: { $in: ['Pending', 'pending'] } }, { $set: { status: 'Cancelled', resolutionReason: reason } }, { session })
        }
        schedule.status = 'Draft'
        schedule.processedAt = undefined
        schedule.readyAt = undefined
      }
      // Processing and request submission both write this schedule in their transaction.
      schedule.requestRevision = (schedule.requestRevision || 0) + 1
      await schedule.save({ session })
      if (action === 'process' || action === 'reopen') {
        await recordScheduleAction({ studentId: context.student._id, term: context.term._id, staff: req.user,
          action: action === 'process' ? 'PROCESSED' : 'REOPENED', reason, session })
        return
      }
      await WorkflowAction.create([{
        student: context.student._id, term: context.term._id,
        action: { ready: 'SENT_FOR_REVIEW', 'return-to-draft': 'REVIEW_WITHDRAWN' }[action],
        ...(returnsToDraft ? { reason } : {}),
        performedBy: { name: req.user.fullName, role: req.user.role },
      }], { session })
    })
    const event = { ready: 'ADVISING_REVIEW_READY', process: 'SCHEDULE_PROCESSED', reopen: 'SCHEDULE_REOPENED', 'return-to-draft': 'SCHEDULE_REOPENED' }[action];
    await notifications.safeEmit(event, { studentId: req.workflowStudent._id, dedupeKey: `${schedule._id}:${schedule.requestRevision}`, details: reason });
    return res.json({ message: { ready: 'Schedule is ready for student review. The student can view it and request slot changes.', process: 'Schedule processed. The student can view and download the final schedule.', reopen: 'Schedule reopened as a draft and hidden from the student until it is marked ready again.', 'return-to-draft': 'Schedule returned to Draft. Editing is enabled, student access is hidden, and Pending slot-change requests have been cancelled.' }[action], schedule, validation })
  } catch (error) { sendError(error, res, next) }
  finally { if (session) await session.endSession() }
}

module.exports = { loadWorkflowStudent, getValidation, transition }
