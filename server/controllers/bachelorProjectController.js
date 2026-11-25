const mongoose = require('mongoose')
const Student = require('../models/Student')
const StudentSchedule = require('../models/StudentSchedule')
const Term = require('../models/Term')
const CourseOffering = require('../models/CourseOffering')
const CourseResult = require('../models/CourseResult')
const WorkflowAction = require('../models/WorkflowAction')
const { Slot } = require('../models/Slot')
const { getAdvisingInfo } = require('../services/advisingInfoService')
const { getLatestActions } = require('../services/studentWorkflow')
const { courseCategory, validateBachelorCourses, extraHoursFor, offeringProblem, projectAttemptProblem } = require('../services/bachelorProjectService')
const { pickCurrentTerm } = require('../utils/termRules')
const mandatorySelectionService = require('../services/mandatorySelectionService')
const { normalBachelorPlan, bachelorSemesterProblem, lockNormalPlan } = require('../services/normalBachelorPlan')
const models = { Course: require('../models/Course'), Curriculum: require('../models/Curriculum'), CourseResult }

async function loadStudent(req, res, next) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.studentId)) return res.status(400).json({ message: 'Invalid student record ID.' })
    const student = await Student.findOne({ _id: req.params.studentId, role: 'student', studentType: { $in: ['Advising', 'Normal'] }, isActive: true }).lean()
    if (!student) return res.status(404).json({ message: 'Active student not found.' })
    const terms = await Term.find({ season: { $in: ['Winter', 'Spring'] } }).sort({ termStart: -1 }).lean()
    const termId = req.body?.termId || req.query.termId || pickCurrentTerm(terms)?._id
    if (termId && !terms.some(term => String(term._id) === String(termId))) return res.status(400).json({ message: 'Select a valid Winter or Spring term.' })
    const latest = (await getLatestActions([student._id], termId)).get(String(student._id))
    req.bachelorTerms = terms
    req.bachelorTermId = termId
    req.bachelorStudent = student
    req.advisingInfo = await getAdvisingInfo(student, models, latest)
    res.set('Cache-Control', 'private, no-store')
    next()
  } catch (error) { next(error) }
}

async function getBachelorProject(req, res, next) {
  try {
    const terms = req.bachelorTerms
    const termId = req.bachelorTermId
    if (termId && !terms.some(term => String(term._id) === String(termId))) {
      return res.status(400).json({ message: 'Select a Winter or Spring term.' })
    }
    const student = req.bachelorStudent
    const normalPlan = normalBachelorPlan(student)
    const attempts = await StudentSchedule.find({ student: student._id, 'bachelorProject.season': { $exists: true } }).populate('term', 'season academicYear termStart').lean()
    const projectRestriction = termId ? projectAttemptProblem(attempts, terms.find(term => String(term._id) === String(termId))) : null
    const results = await CourseResult.find({ student: student._id, countsTowardCompletion: true, outcome: { $in: ['passed', 'exempt'] } }).lean()
    const completed = new Set(results.map(result => String(result.course)))
    let schedule = null
    let offerings = []
    if (termId) {
      ;[schedule, offerings] = await Promise.all([
        StudentSchedule.findOne({ student: student._id, term: termId }).lean(),
        CourseOffering.find({ term: termId, isPublished: true }).populate('course').lean(),
      ])
    }
    let mandatoryOfferingIds = []
    let lockedMandatoryOfferingIds = []
    let creditApprovals = []
    if (req.advisingInfo.bachelorEligibility.eligible === true && termId) {
      const selection = await mandatorySelectionService.loadMandatorySelection(student, termId)
      mandatoryOfferingIds = selection.mandatory.filter(course => !course.removalApproved && !course.unavailableReason).map(course => String(course.offeringId))
      lockedMandatoryOfferingIds = selection.mandatory.filter(course => !course.removalApproved && course.offeringId && schedule?.courses.some(saved => String(saved.courseOffering) === String(course.offeringId))).map(course => String(course.offeringId))
      creditApprovals = selection.allowance.increaseAllowed ? selection.approvals : []
    }
    return res.json({
      terms, termId, schedule, projectRestriction, studentType: student.studentType, normalPlan,
      canBuildSchedule: req.advisingInfo.bachelorEligibility.eligible === true,
      mandatoryOfferingIds,
      lockedMandatoryOfferingIds,
      allowedHours: req.advisingInfo.creditHourAllowance.allowedHours,
      creditApprovals,
      eligibility: normalPlan?.courseworkNow && req.advisingInfo.bachelorEligibility.eligible === true
        ? { eligible: false, reason: `The bachelor project is planned for semester ${normalPlan.projectSemester}. Semester ${student.currentSemester} follows the semester-10 coursework plan.` }
        : req.advisingInfo.bachelorEligibility,
      scheduleStatus: req.advisingInfo.scheduleStatus,
      extraHoursAllowed: req.advisingInfo.creditHourAllowance.increaseAllowed === true,
      offerings: offerings.filter(offering => offering.course && courseCategory(offering.course)).map(offering => ({
        id: offering._id, courseId: offering.course._id, code: offering.course.courseCode, name: offering.course.name,
        creditHours: offering.course.creditHours, category: courseCategory(offering.course),
        unavailableReason: offeringProblem(offering, student, completed),
      })),
    })
  } catch (error) { next(error) }
}

async function saveBachelorProject(req, res, next) {
  try {
    const { termId, offeringIds } = req.body || {}
    if (!mongoose.isObjectIdOrHexString(termId) || !Array.isArray(offeringIds) ||
        offeringIds.length > 4 || !offeringIds.every(id => mongoose.isObjectIdOrHexString(id))) {
      return res.status(400).json({ message: 'Select a term and up to four valid course offerings.' })
    }
    if (new Set(offeringIds.map(id => id.toLowerCase())).size !== offeringIds.length) {
      return res.status(400).json({ message: 'The same offering cannot be selected twice.' })
    }
    if (req.advisingInfo.bachelorEligibility.eligible !== true) {
      return res.status(409).json({ message: req.advisingInfo.bachelorEligibility.reason })
    }
    const plan = normalBachelorPlan(req.bachelorStudent)
    if (plan && !plan.projectNow) return res.status(409).json({ message: `The bachelor project is planned for semester ${plan.projectSemester}. Semester ${plan.currentSemester} is reserved for coursework.` })
    if (!['Not Started', 'Draft', 'Reopened'].includes(req.advisingInfo.scheduleStatus) && !(req.bachelorStudent.studentType === 'Normal' && !req.advisingInfo.scheduleStatus)) {
      return res.status(409).json({ message: 'Reopen the schedule before changing the bachelor project.' })
    }
    const term = await Term.findById(termId).lean()
    if (!term || !['Winter', 'Spring'].includes(term.season)) {
      return res.status(400).json({ message: 'The bachelor project must be taken in Winter or Spring.' })
    }
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds }, term: term._id, isPublished: true }).populate('course').lean()
    if (offerings.length !== offeringIds.length || offerings.some(offering => !offering.course)) {
      return res.status(400).json({ message: 'All courses must have published offerings in the selected term.' })
    }
    const courses = offerings.map(offering => offering.course)
    const error = validateBachelorCourses(courses)
    if (error) return res.status(400).json({ message: error })
    if (courses.length > 0 && req.advisingInfo.creditHourAllowance.increaseAllowed !== true) {
      return res.status(409).json({ message: 'Extra hours cannot be added while the student is on probation or their GPA is missing.' })
    }

    const student = req.bachelorStudent
    const results = await CourseResult.find({ student: student._id, countsTowardCompletion: true, outcome: { $in: ['passed', 'exempt'] } }).lean()
    const completed = new Set(results.map(result => String(result.course)))
    for (const offering of offerings) {
      const problem = offeringProblem(offering, student, completed)
      if (problem) return res.status(400).json({ message: `${offering.course.courseCode}: ${problem}` })
    }
    const mandatorySelection = await mandatorySelectionService.loadMandatorySelection(student, term._id)
    const priorityIssue = mandatorySelectionService.validateMandatoryPriority(mandatorySelection, courses, { bachelor: true })
    if (priorityIssue) return res.status(409).json({ message: priorityIssue })

    // Save the draft and its workflow action together; neither should exist on its own.
    const session = await mongoose.startSession()
    let schedule
    try {
      await session.withTransaction(async () => {
        // Serialize project saves for this student so two terms cannot both claim the project.
        if (student.studentType === 'Normal') {
          await lockNormalPlan(student, session)
          await Student.updateOne({ _id: student._id }, { $set: { bachelorSemester: plan.projectSemester } }, { session, runValidators: true })
        }
        else await Student.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session })
        const attempts = await StudentSchedule.find({ student: student._id, 'bachelorProject.season': { $exists: true } }).populate('term', 'season academicYear termStart').session(session).lean()
        const attemptIssue = projectAttemptProblem(attempts, term)
        if (attemptIssue) throw Object.assign(new Error(attemptIssue), { status: 409 })
        const existing = await StudentSchedule.findOne({ student: student._id, term: term._id }).session(session)
        if (existing && existing.status !== 'Draft') throw Object.assign(new Error('A processed schedule cannot be replaced by a bachelor draft.'), { status: 409 })
        const requiredIds = new Set(mandatorySelection.mandatory.filter(course => !course.removalApproved).map(course => String(course.offeringId)))
        const removedRequired = existing?.courses.some(course => requiredIds.has(String(course.courseOffering)) && !offeringIds.includes(String(course.courseOffering)))
        if (removedRequired) throw Object.assign(new Error('Required courses cannot be removed from the bachelor form. Manage them in Mandatory courses above.'), { status: 409 })
        // Keep existing slot selections for retained courses. Newly selected courses still need slots.
        const assignments = offerings.map(offering => {
          const saved = existing?.courses.find(course => String(course.courseOffering) === String(offering._id))
          return {
            courseOffering: offering._id, creditHours: offering.course.creditHours,
            lectureSlots: saved?.lectureSlots || [], tutorialSlots: saved?.tutorialSlots || [], labSlots: saved?.labSlots || [],
          }
        })
        // Removing a course also releases its reserved seats in the same transaction.
        const slotsOf = courses => courses.flatMap(course => [...(course.lectureSlots || []), ...(course.tutorialSlots || []), ...(course.labSlots || [])]).map(String)
        const retainedSlots = new Set(slotsOf(assignments))
        const leavingSlots = slotsOf(existing?.courses || []).filter(id => !retainedSlots.has(id))
        if (leavingSlots.length) await Slot.updateMany({ _id: { $in: leavingSlots }, assignedCount: { $gt: 0 } }, { $inc: { assignedCount: -1 } }, { session })
        const values = {
          scheduleType: student.studentType === 'Advising' ? 'Advising' : 'Standard',
          bachelorProject: { season: term.season, outcome: existing?.bachelorProject?.outcome || 'pending' }, courses: assignments,
          totalCreditHours: courses.reduce((total, course) => total + course.creditHours, 0),
          extraHours: extraHoursFor(courses), status: 'Draft',
        }
        const sameCourses = existing && existing.courses.length === assignments.length &&
          assignments.every(course => existing.courses.some(saved => String(saved.courseOffering) === String(course.courseOffering) && saved.creditHours === course.creditHours))
        if (sameCourses && existing.bachelorProject?.season && existing.extraHours) values.extraHours = existing.extraHours
        if (existing) {
          existing.set(values)
          schedule = await existing.save({ session })
        } else {
          ;[schedule] = await StudentSchedule.create([{ student: student._id, term: term._id, ...values }], { session })
        }
        await WorkflowAction.create([{
          student: student._id, term: term._id, action: 'DRAFT_SAVED',
          performedBy: { name: req.user.fullName, role: req.user.role },
        }], { session })
      })
    } finally { await session.endSession() }
    return res.json({ message: 'Bachelor-project draft saved.', schedule })
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message })
    if (error.code === 11000) return res.status(409).json({ message: 'The schedule changed. Reload it before saving again.' })
    next(error)
  }
}

async function saveNormalBachelorPlan(req, res, next) {
  const student = req.bachelorStudent
  const projectSemester = req.body?.projectSemester
  if (student.studentType !== 'Normal') return res.status(400).json({ message: 'Semester exchange applies to normal students only.' })
  if (![8, 10].includes(projectSemester)) return res.status(400).json({ message: 'Choose semester 8 or 10 for the bachelor project.' })
  const semesterProblem = bachelorSemesterProblem(student)
  if (semesterProblem) return res.status(409).json({ message: semesterProblem })
  let session
  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      await lockNormalPlan(student, session)
      if (student.bachelorSemester === projectSemester) return
      const schedules = await StudentSchedule.find({ student: student._id }).session(session).lean()
      const savedSemester = normalBachelorPlan(student).projectSemester
      if (schedules.some(schedule => schedule.bachelorProject?.season)) {
        throw Object.assign(new Error(`The bachelor project is already recorded in a schedule. Its semester cannot be changed here. The saved choice is semester ${savedSemester}.`), { status: 409 })
      }
      const draftsWithCourses = schedules.filter(schedule => schedule.status === 'Draft' && schedule.courses?.length)
      if (draftsWithCourses.length) {
        throw Object.assign(new Error(`Cannot switch to semester ${projectSemester}: this student has courses saved in ${draftsWithCourses.length === 1 ? 'a draft schedule' : `${draftsWithCourses.length} draft schedules`}. Remove those courses from the drafts first, then choose the new project semester. The saved choice is still semester ${savedSemester}.`), { status: 409 })
      }
      await Student.updateOne({ _id: student._id }, { $set: { bachelorSemester: projectSemester } }, { session, runValidators: true })
    })
    return res.json({ message: 'Bachelor semester choice saved.', normalPlan: normalBachelorPlan({ ...student, bachelorSemester: projectSemester }) })
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message })
    next(error)
  } finally { if (session) await session.endSession() }
}

module.exports = { loadStudent, getBachelorProject, saveBachelorProject, saveNormalBachelorPlan }
