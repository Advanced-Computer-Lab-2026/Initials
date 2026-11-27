const Student = require('../models/Student')
const User = require('../models/User')
const { getWorkflowState, getStatuses } = require('../services/workflowStatus')
const { ADVISING_REASONS, PENDING_REQUEST_TYPES } = require('../utils/enums')
const { getLatestActions } = require('../services/studentWorkflow')

const ADVISING = { role: 'student', studentType: 'Advising' }
const ADVISOR_FIELDS = 'fullName email'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Shape the client expects; workflow status comes from the latest completed action.
function toAdvisingStudent(student, latest) {
  const { status, blockingStep } = getWorkflowState(student.studentType, latest?.action)
  return {
    _id: student._id,
    studentId: student.studentId,
    fullName: student.fullName,
    email: student.email,
    major: student.major,
    currentSemester: student.currentSemester,
    assignedAdvisor: student.advisor ? { fullName: student.advisor.fullName, email: student.advisor.email } : null,
    workflowStatus: status,
    blockingStep: blockingStep || '',
    workflowUpdatedAt: latest?.completedAt ?? student.updatedAt,
    advisingReason: student.advisingReason || '',
    // The schedule status is the workflow status: it is derived from the latest action, never stored.
    scheduleStatus: status,
    pendingRequestType: student.pendingRequestType || '',
  }
}

async function listAdvisingStudents(req, res, next) {
  try {
    const { studentSearchQuery = '', advisor = '', major = '', advisingReason = '', scheduleStatus = '', pendingRequestType = '' } = req.query
    const query = { ...ADVISING }
    if (studentSearchQuery.trim()) {
      const search = new RegExp(escapeRegex(studentSearchQuery.trim()), 'i')
      query.$or = [{ studentId: search }, { fullName: search }, { email: search }]
    }
    if (advisor) {
      const advisorUser = advisor === 'me'
        ? req.user
        : await User.findOne({ email: String(advisor).toLowerCase(), role: 'ta' }).select('_id').lean()
      // An unknown advisor matches no students.
      query.advisor = advisorUser ? advisorUser._id : { $in: [] }
    }
    if (major) query.major = major
    if (advisingReason) query.advisingReason = advisingReason
    if (pendingRequestType) query.pendingRequestType = pendingRequestType

    const [matching, majors, advisingReasons, pendingRequestTypes, advisorIds] = await Promise.all([
      Student.find(query).populate('advisor', ADVISOR_FIELDS).sort({ fullName: 1, studentId: 1 }).lean(),
      Student.distinct('major', ADVISING),
      Student.distinct('advisingReason', ADVISING),
      Student.distinct('pendingRequestType', ADVISING),
      Student.distinct('advisor', { ...ADVISING, advisor: { $ne: null } }),
    ])
    const [latestByStudent, advisors] = await Promise.all([
      getLatestActions(matching.map((student) => student._id)),
      User.find({ _id: { $in: advisorIds } }).select(ADVISOR_FIELDS).sort({ fullName: 1, email: 1 }).lean(),
    ])

    const clean = (values) => [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))].sort()
    // The schedule status is derived, so it is filtered here instead of in the database query.
    const students = matching
      .map((student) => toAdvisingStudent(student, latestByStudent.get(String(student._id))))
      .filter((student) => !scheduleStatus || student.scheduleStatus === scheduleStatus)
    // Every possible value is offered, not only the ones some student has today.
    return res.json({
      students,
      filterOptions: {
        advisors: advisors.map(({ fullName, email }) => ({ fullName, email })),
        majors: clean(majors),
        advisingReasons: clean([...ADVISING_REASONS, ...advisingReasons]),
        scheduleStatuses: getStatuses('Advising'),
        pendingRequestTypes: clean([...PENDING_REQUEST_TYPES, ...pendingRequestTypes]),
      },
    })
  } catch (error) {
    return next(error)
  }
}

async function getAdvisingStudent(req, res, next) {
  try {
    const student = await Student.findOne({ ...ADVISING, studentId: req.params.studentId }).populate('advisor', ADVISOR_FIELDS).lean()
    if (!student) return res.status(404).json({ message: 'Advising student not found.' })
    const latest = (await getLatestActions([student._id])).get(String(student._id))
    return res.json({ student: toAdvisingStudent(student, latest) })
  } catch (error) {
    return next(error)
  }
}

module.exports = { listAdvisingStudents, getAdvisingStudent }
