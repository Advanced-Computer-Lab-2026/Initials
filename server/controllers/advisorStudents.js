const AdvisingStudent = require('../models/AdvisingStudent')

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function listAdvisingStudents(req, res, next) {
  try {
    const { studentSearchQuery = '', advisor = '', major = '', advisingReason = '', scheduleStatus = '', pendingRequestType = '' } = req.query
    const query = {}
    if (studentSearchQuery.trim()) {
      const search = new RegExp(escapeRegex(studentSearchQuery.trim()), 'i')
      query.$or = [{ studentId: search }, { fullName: search }, { email: search }]
    }
    if (advisor) {
      const advisorEmail = advisor === 'me' ? req.user.email : advisor
      if (!advisorEmail) return res.status(401).json({ message: 'The signed-in advisor email is unavailable.' })
      query['assignedAdvisor.email'] = String(advisorEmail).toLowerCase()
    }
    if (major) query.major = major
    if (advisingReason) query.advisingReason = advisingReason
    if (scheduleStatus) query.scheduleStatus = scheduleStatus
    if (pendingRequestType) query.pendingRequestType = pendingRequestType

    const students = await AdvisingStudent.find(query)
      .select('studentId fullName email major assignedAdvisor workflowStatus blockingStep workflowUpdatedAt advisingReason scheduleStatus pendingRequestType')
      .sort({ fullName: 1, studentId: 1 })
      .lean()

    return res.json({ students })
  } catch (error) {
    return next(error)
  }
}

async function getAdvisingStudent(req, res, next) {
  try {
    const student = await AdvisingStudent.findOne({ studentId: req.params.studentId }).lean()
    if (!student) return res.status(404).json({ message: 'Advising student not found.' })
    return res.json({ student })
  } catch (error) {
    return next(error)
  }
}

module.exports = { listAdvisingStudents, getAdvisingStudent }
