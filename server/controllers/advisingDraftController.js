const mongoose = require('mongoose')
const Student = require('../models/Student')
const Term = require('../models/Term')
const StudentSchedule = require('../models/StudentSchedule')
const WorkflowAction = require('../models/WorkflowAction')
const { pickCurrentTerm } = require('../utils/termRules')
const { calculateAllowance } = require('../services/advisingEligibility')
const { getLatestActions } = require('../services/studentWorkflow')
const { getWorkflowState } = require('../services/workflowStatus')
const { getAdvisingInfo } = require('../services/advisingInfoService')
const { normalBachelorPlan, bachelorSemesterProblem, lockNormalPlan } = require('../services/normalBachelorPlan')
const academicModels = { Curriculum: require('../models/Curriculum'), Course: require('../models/Course'), CourseResult: require('../models/CourseResult') }

async function loadDraftStudent(req, res, next) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.studentId)) return res.status(400).json({ message: 'Invalid student record ID.' })
    req.draftStudent = await Student.findOne({ _id: req.params.studentId, role: 'student', studentType: { $in: ['Advising', 'Normal'] }, isActive: true }).lean()
    if (!req.draftStudent) return res.status(404).json({ message: 'Active student not found.' })
    if (req.draftStudent.studentType === 'Normal') {
      const semesterProblem = bachelorSemesterProblem(req.draftStudent)
      if (semesterProblem) return res.status(409).json({ message: semesterProblem })
      const info = await getAdvisingInfo(req.draftStudent, academicModels)
      if (info.bachelorEligibility.eligible !== true) return res.status(409).json({ message: info.bachelorEligibility.reason })
      const termId = req.body?.termId || req.query.termId
      if (termId && mongoose.isObjectIdOrHexString(termId)) {
        const term = await Term.findById(termId).lean()
        if (term && !['Winter', 'Spring'].includes(term.season)) return res.status(400).json({ message: 'Normal bachelor drafts require a Winter or Spring term.' })
      }
    }
    res.set('Cache-Control', 'private, no-store')
    next()
  } catch (error) { next(error) }
}

async function getAdvisingDraft(req, res, next) {
  try {
    const terms = await Term.find(req.draftStudent.studentType === 'Normal' ? { season: { $in: ['Winter', 'Spring'] } } : {}).sort({ termStart: -1 }).lean()
    const termId = req.query.termId || pickCurrentTerm(terms)?._id
    if (termId && !terms.some(term => String(term._id) === String(termId))) return res.status(400).json({ message: 'Select a valid academic term.' })
    const schedule = termId ? await StudentSchedule.findOne({ student: req.draftStudent._id, term: termId }).lean() : null
    const latest = termId ? (await getLatestActions([req.draftStudent._id], termId)).get(String(req.draftStudent._id)) : null
    const editable = ['Not Started', 'Draft', 'Reopened'].includes(getWorkflowState('Advising', latest?.action).status)
    const workflowStatus = getWorkflowState(req.draftStudent.studentType, latest?.action).status
    const scheduleStatus = ['Processed', 'Ready for Student Review'].includes(schedule?.status) ? schedule.status : workflowStatus || schedule?.status
    return res.json({ terms, termId, schedule, scheduleStatus, studentType: req.draftStudent.studentType, normalPlan: normalBachelorPlan(req.draftStudent), canEdit: schedule?.status === 'Draft' && editable, creditHourAllowance: calculateAllowance(req.draftStudent) })
  } catch (error) { next(error) }
}

async function createAdvisingDraft(req, res, next) {
  try {
    const termId = req.body?.termId
    if (!mongoose.isObjectIdOrHexString(termId)) return res.status(400).json({ message: 'Select a valid academic term.' })
    const term = await Term.findById(termId).lean()
    if (!term) return res.status(404).json({ message: 'Academic term not found.' })

    const session = await mongoose.startSession()
    let schedule
    let created = false
    try {
      await session.withTransaction(async () => {
        await lockNormalPlan(req.draftStudent, session)
        created = false
        schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: term._id }).session(session)
        if (schedule) {
          // Explicitly start a bachelor draft from a normal student's assigned schedule, keeping seats and courses.
          if (req.draftStudent.studentType !== 'Normal' || schedule.status !== 'Processed' || schedule.bachelorProject?.season) return
          schedule.status = 'Draft'
          schedule.processedAt = undefined
          await schedule.save({ session })
          await WorkflowAction.create([{
            student: req.draftStudent._id, term: term._id, action: 'DRAFT_SAVED',
            performedBy: { name: req.user.fullName, role: req.user.role },
          }], { session })
          return
        }
        ;[schedule] = await StudentSchedule.create([{
          student: req.draftStudent._id, term: term._id, status: 'Draft', courses: [], totalCreditHours: 0,
          scheduleType: req.draftStudent.studentType === 'Advising' ? 'Advising' : 'Standard',
        }], { session })
        await WorkflowAction.create([{
          student: req.draftStudent._id, term: term._id, action: 'DRAFT_SAVED',
          performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
        created = true
      })
    } finally { await session.endSession() }

    if (!created && schedule.status !== 'Draft') return res.status(409).json({ message: 'A processed schedule already exists. Reopen it through the scheduling workflow instead.' })
    return res.status(created ? 201 : 200).json({ message: created ? 'Empty draft created. You can add courses and groups next.' : 'A draft already exists for this term. Its saved selections were preserved.', schedule })
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message })
    if (error.code === 11000) return res.status(409).json({ message: 'A schedule was created for this term. Reload to view it.' })
    next(error)
  }
}

async function saveAdvisingDraft(req, res, next) {
  try {
    const termId = req.body?.termId
    if (!mongoose.isObjectIdOrHexString(termId)) return res.status(400).json({ message: 'Select a valid academic term.' })
    const term = await Term.findById(termId).lean()
    if (!term) return res.status(404).json({ message: 'Academic term not found.' })
    const latest = (await getLatestActions([req.draftStudent._id], termId)).get(String(req.draftStudent._id))
    if (!['Not Started', 'Draft', 'Reopened'].includes(getWorkflowState('Advising', latest?.action).status)) {
      return res.status(409).json({ message: 'Reopen this schedule before saving changes to its draft.' })
    }
    const session = await mongoose.startSession()
    let schedule
    try {
      await session.withTransaction(async () => {
        schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: term._id }).session(session)
        if (!schedule) throw Object.assign(new Error('Create a draft for this term first.'), { status: 404 })
        if (schedule.status !== 'Draft') throw Object.assign(new Error('A processed schedule cannot be saved as a draft. Reopen it first.'), { status: 409 })
        // A checkpoint preserves all selections; completing groups and times is not required.
        schedule.updatedAt = new Date()
        await schedule.save({ session })
        await WorkflowAction.create([{
          student: req.draftStudent._id, term: term._id, action: 'DRAFT_SAVED',
          performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
      })
    } finally { await session.endSession() }
    return res.json({ message: 'Draft saved. You can return to this term and continue editing later.', schedule })
  } catch (error) {
    if ([404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message })
    next(error)
  }
}

module.exports = { loadDraftStudent, getAdvisingDraft, createAdvisingDraft, saveAdvisingDraft }
