const mongoose = require('mongoose')
const Term = require('../models/Term')
const StudentSchedule = require('../models/StudentSchedule')
const CourseOffering = require('../models/CourseOffering')
const { Slot } = require('../models/Slot')
const WorkflowAction = require('../models/WorkflowAction')
const { getLatestActions } = require('../services/studentWorkflow')
const { getWorkflowState } = require('../services/workflowStatus')
const { requiredSessionsOf, findOverlap } = require('../utils/groupRules')

const fields = { lecture: 'lectureSlots', tutorial: 'tutorialSlots', lab: 'labSlots' }
function problem(message, status = 409) {
  const error = new Error(message)
  error.status = status
  return error
}

function getAssignedSlotIds(course) {
  return [...(course.lectureSlots || []), ...(course.tutorialSlots || []), ...(course.labSlots || [])].map(String)
}

async function reserveSeat(slot, session) {
  const result = await Slot.updateOne(
    { _id: slot._id, $expr: { $lt: ['$assignedCount', '$capacity'] } },
    { $inc: { assignedCount: 1 } },
    { session },
  )
  if (result.modifiedCount !== 1) {
    throw problem('This session is full. No changes were saved. Refresh and choose another time.')
  }
}

async function releaseSeat(slotId, session) {
  const result = await Slot.updateOne(
    { _id: slotId, assignedCount: { $gt: 0 } },
    { $inc: { assignedCount: -1 } },
    { session },
  )
  if (result.modifiedCount !== 1) {
    throw problem('The original session seat count is inconsistent. Ask the coordinator to check it; no changes were saved.')
  }
}

async function saveDraft(schedule, user, session) {
  await schedule.save({ session })
  await WorkflowAction.create([{
    student: schedule.student,
    term: schedule.term,
    action: 'DRAFT_SAVED',
    performedBy: { name: user.fullName, role: user.role },
  }], { session })
}

async function loadSchedule(req, session = null) {
  const termId = req.body?.termId || req.query.termId
  if (!mongoose.isObjectIdOrHexString(termId)) {
    throw problem('Select a valid academic term.', 400)
  }
  if (!mongoose.isObjectIdOrHexString(req.params.offeringId)) {
    throw problem('Select a valid saved course.', 400)
  }
  const term = await Term.findById(termId).session(session).lean()
  if (!term) {
    throw problem('Academic term not found.', 404)
  }
  const schedule = await StudentSchedule.findOne({ student: req.draftStudent._id, term: term._id }).session(session)
  const assignment = schedule?.courses.find(row => String(row.courseOffering) === req.params.offeringId.toLowerCase())
  if (!assignment) {
    throw problem('Save this course in the selected term’s draft before assigning its times.')
  }
  const offering = await CourseOffering.findOne({ _id: req.params.offeringId, term: term._id })
    .populate('course')
    .populate({ path: 'slots', populate: { path: 'instructor', select: 'fullName staffType' } })
    .session(session)
    .lean()
  if (!offering?.course) {
    throw problem('The saved course offering could not be found.', 404)
  }
  const latest = (await getLatestActions([req.draftStudent._id], term._id)).get(String(req.draftStudent._id))
  const status = getWorkflowState('Advising', latest?.action).status
  const editable = schedule.status === 'Draft' && ['Not Started', 'Draft', 'Reopened'].includes(status)
  let blocked = null
  if (!editable) {
    blocked = 'Reopen this schedule before assigning course times.'
  } else if (!offering.isPublished) {
    blocked = 'This course offering is no longer published.'
  }
  const savedIds = [...new Set(schedule.courses.flatMap(getAssignedSlotIds))]
  const savedSlots = await Slot.find({ _id: { $in: savedIds } }).session(session).lean()
  if (savedSlots.length !== savedIds.length) {
    throw problem('Some saved timetable slots are missing. Ask the coordinator to restore them before assigning more times.')
  }
  return { schedule, assignment, offering, savedSlots, editable, blocked, required: requiredSessionsOf(offering.slots, offering.course) }
}

async function getCourseSlots(req, res, next) {
  try {
    const data = await loadSchedule(req)
    const assignedIds = getAssignedSlotIds(data.assignment)
    let replacingId = req.query.replacingSlotId

    if (replacingId) {
      if (!mongoose.isObjectIdOrHexString(replacingId)) {
        throw problem('Select a valid assigned session to change.', 400)
      }
      replacingId = replacingId.toLowerCase()
      if (!assignedIds.includes(replacingId)) {
        throw problem('This session is not assigned to the student.', 400)
      }
    }

    const slots = []
    for (const slot of data.offering.slots) {
      let conflict = null
      for (const assignedSlot of data.savedSlots) {
        const assignedId = String(assignedSlot._id)
        if (assignedId === String(slot._id)) continue
        if (assignedId === replacingId) continue
        if (findOverlap([slot, assignedSlot])) {
          conflict = `Overlaps with an assigned session on ${assignedSlot.day}, ${assignedSlot.startTime}-${assignedSlot.endTime}.`
          break
        }
      }
      slots.push({
        id: String(slot._id),
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        instructor: slot.instructor?.fullName || '',
        remainingCapacity: Math.max(0, slot.capacity - slot.assignedCount),
        selected: assignedIds.includes(String(slot._id)),
        conflict,
      })
    }

    return res.json({
      course: {
        id: data.offering._id,
        code: data.offering.course.courseCode,
        name: data.offering.course.name,
      },
      required: data.required,
      canEdit: !data.blocked,
      canRemove: data.editable,
      blocked: data.blocked,
      slots,
    })
  } catch (error) {
    sendError(error, res, next)
  }
}

async function getSavedCourses(req, res, next) {
  try {
    const termId = req.query.termId
    if (!mongoose.isObjectIdOrHexString(termId)) {
      throw problem('Select a valid academic term.', 400)
    }

    const schedule = await StudentSchedule.findOne({
      student: req.draftStudent._id,
      term: termId,
    }).lean()
    const savedCourses = schedule?.courses || []
    const offeringIds = savedCourses.map(course => course.courseOffering)
    const offerings = await CourseOffering.find({
      _id: { $in: offeringIds },
      term: termId,
    }).populate('course').lean()

    const courses = []
    for (const savedCourse of savedCourses) {
      const offering = offerings.find(item => String(item._id) === String(savedCourse.courseOffering))
      courses.push({
        id: String(savedCourse.courseOffering),
        code: offering?.course?.courseCode || 'Unavailable course',
        name: offering?.course?.name || 'Ask the coordinator to restore this offering.',
      })
    }
    return res.json({ courses })
  } catch (error) {
    sendError(error, res, next)
  }
}

async function assignCourseSlots(req, res, next) {
  const ids = req.body?.slotIds
  if (!Array.isArray(ids)) {
    return res.status(400).json({ message: 'Select course times to assign.' })
  }
  if (ids.length === 0) {
    return res.status(400).json({ message: 'Select at least one course time.' })
  }
  for (const id of ids) {
    if (!mongoose.isObjectIdOrHexString(id)) {
      return res.status(400).json({ message: 'A selected course time is invalid.' })
    }
  }
  const uniqueIds = new Set(ids.map(id => id.toLowerCase()))
  if (uniqueIds.size !== ids.length) {
    return res.status(400).json({ message: 'The same course time cannot be selected twice.' })
  }
  let session
  try {
    session = await mongoose.startSession()
    let schedule
    let added
    await session.withTransaction(async () => {
      const context = await loadSchedule(req, session)
      const { assignment, offering, savedSlots, blocked, required } = context
      if (blocked) {
        throw problem(blocked)
      }
      const slots = []
      for (const id of ids) {
        const slot = offering.slots.find(item => String(item._id) === id.toLowerCase())
        if (!slot) {
          throw problem('Every selected time must belong to this course offering.', 400)
        }
        if (!fields[slot.type]) {
          throw problem('This session type is invalid.', 400)
        }
        slots.push(slot)
      }
      const existing = new Set(getAssignedSlotIds(assignment))
      const additions = slots.filter(slot => !existing.has(String(slot._id)))
      for (const [type, field] of Object.entries(fields)) {
        const alreadyAssigned = assignment[field].length
        const newlySelected = additions.filter(slot => slot.type === type).length
        const totalSessions = alreadyAssigned + newlySelected
        if (totalSessions > required[type]) {
          throw problem(`This course requires ${required[type]} ${type} session(s). Do not select additional sessions of this type.`)
        }
      }
      const overlap = findOverlap([...savedSlots, ...additions])
      if (overlap) {
        throw problem(`These times overlap on ${overlap[0].day}: ${overlap[0].startTime}–${overlap[0].endTime} and ${overlap[1].startTime}–${overlap[1].endTime}. Choose a different time.`)
      }
      // A failed reservation rolls back every change in this transaction.
      for (const slot of [...additions].sort((a, b) => String(a._id).localeCompare(String(b._id)))) {
        await reserveSeat(slot, session)
        assignment[fields[slot.type]].push(slot._id)
      }
      schedule = context.schedule
      added = additions.length
      if (added) {
        await saveDraft(schedule, req.user, session)
      }
    })
    return res.json({ message: added ? 'Course times assigned and saved to the draft.' : 'These course times are already assigned.', schedule })
  } catch (error) {
    sendError(error, res, next)
  } finally {
    if (session) await session.endSession()
  }
}

function sendError(error, res, next) {
  if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message })
  next(error)
}

function getSlotField(course, slotId) {
  for (const field of Object.values(fields)) {
    const assignedIds = course[field].map(String)
    if (assignedIds.includes(slotId)) {
      return field
    }
  }
  throw problem('This session is no longer assigned to this course. Refresh the timetable.', 404)
}

async function changeAssignedSlot(req, res, next) {
  const oldSlotId = req.params.slotId
  const newSlotId = req.body?.replacementSlotId

  if (!mongoose.isObjectIdOrHexString(oldSlotId)) {
    return res.status(400).json({ message: 'Select a valid assigned session.' })
  }
  if (!mongoose.isObjectIdOrHexString(newSlotId)) {
    return res.status(400).json({ message: 'Select a valid replacement session.' })
  }

  let session
  try {
    session = await mongoose.startSession()
    let schedule

    await session.withTransaction(async () => {
      const data = await loadSchedule(req, session)
      if (data.blocked) {
        throw problem(data.blocked)
      }

      schedule = data.schedule
      const course = data.assignment
      const field = getSlotField(course, oldSlotId.toLowerCase())
      const replacement = data.offering.slots.find(slot => String(slot._id) === newSlotId.toLowerCase())

      if (!replacement) {
        throw problem('Choose a replacement from this course offering.', 400)
      }
      if (fields[replacement.type] !== field) {
        throw problem('The replacement must have the same session type.', 400)
      }
      if (oldSlotId.toLowerCase() === newSlotId.toLowerCase()) {
        return
      }
      if (getAssignedSlotIds(course).includes(String(replacement._id))) {
        throw problem('The replacement session is already assigned.')
      }

      const otherSessions = data.savedSlots.filter(slot => String(slot._id) !== oldSlotId.toLowerCase())
      const clash = findOverlap([...otherSessions, replacement])
      if (clash) {
        throw problem(`The replacement overlaps another assigned session on ${clash[0].day}. Choose a different time.`)
      }

      await reserveSeat(replacement, session)
      await releaseSeat(oldSlotId, session)
      course[field] = course[field].filter(id => String(id) !== oldSlotId.toLowerCase())
      course[field].push(replacement._id)
      await saveDraft(schedule, req.user, session)
    })

    return res.json({ message: 'Session changed. The original seat was released and the replacement reserved.', schedule })
  } catch (error) {
    sendError(error, res, next)
  } finally {
    if (session) await session.endSession()
  }
}

async function removeAssignedSlot(req, res, next) {
  const slotId = req.params.slotId
  if (!mongoose.isObjectIdOrHexString(slotId)) {
    return res.status(400).json({ message: 'Select a valid assigned session.' })
  }

  let session
  try {
    session = await mongoose.startSession()
    let schedule

    await session.withTransaction(async () => {
      const data = await loadSchedule(req, session)
      if (!data.editable) {
        throw problem('Reopen this schedule before removing course times.')
      }

      schedule = data.schedule
      const course = data.assignment
      const field = getSlotField(course, slotId.toLowerCase())

      await releaseSeat(slotId, session)
      course[field] = course[field].filter(id => String(id) !== slotId.toLowerCase())
      await saveDraft(schedule, req.user, session)
    })

    return res.json({ message: 'Session removed and its seat released. The course remains in your draft.', schedule })
  } catch (error) {
    sendError(error, res, next)
  } finally {
    if (session) await session.endSession()
  }
}

module.exports = { getSavedCourses, getCourseSlots, assignCourseSlots, changeAssignedSlot, removeAssignedSlot }
