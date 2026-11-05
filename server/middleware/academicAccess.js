const { academicError, validYear } = require('../services/academicService')
const { isAdvisor } = require('../utils/roles')
const objectIdPattern = /^[a-f\d]{24}$/i

function requireAcademicUser(req, res, next) {
  // req.user MUST be set by verified shared authentication, never by request data.
  const active = req.user?.isActive ?? req.user?.active
  if (!req.user || active !== true) return next(academicError(401, 'UNAUTHENTICATED', 'Please sign in with an active account.'))
  if (!['student', 'advising-student', 'coordinator'].includes(req.user.role) && !isAdvisor(req.user)) {
    return next(academicError(403, 'FORBIDDEN', 'You do not have access to academic records.'))
  }
  next()
}

function requireAcademicStaff(req, res, next) {
  if (req.user?.role !== 'coordinator' && !isAdvisor(req.user)) {
    return next(academicError(403, 'FORBIDDEN', 'Only Advisors and Coordinators may view mandatory-course candidates.'))
  }
  next()
}

function validateAcademicRequest(req, res, next) {
  const studentId = req.params.studentId === 'me' ? String(req.user._id || req.user.studentId || '') : req.params.studentId
  if (!objectIdPattern.test(studentId)) return next(academicError(400, 'INVALID_STUDENT_ID', 'A valid student record ID is required.'))
  const academicYear = req.params.academicYear
  if (academicYear !== undefined && !validYear(academicYear)) {
    return next(academicError(400, 'INVALID_ACADEMIC_YEAR', 'Use an academic year such as 2025-2026.'))
  }
  req.academicRequest = { studentId: studentId.toLowerCase(), academicYear }
  next()
}

function authorizeAcademicStudent(service) {
  return async (req, res, next) => {
    try {
      if (['student', 'advising-student'].includes(req.user.role) &&
        String(req.user._id || req.user.studentId).toLowerCase() !== req.academicRequest.studentId) {
        throw academicError(403, 'FORBIDDEN', 'You may view only your own academic records.')
      }
      req.academicStudent = await service.findStudent(req.academicRequest.studentId)
      next()
    } catch (error) { next(error) }
  }
}

function academicErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)
  if (error.academicError) return res.status(error.status).json({ error: { code: error.code, message: error.message } })
  // Do not return database errors, connection strings, or stacks to clients.
  res.status(500).json({ error: { code: 'ACADEMIC_REQUEST_FAILED', message: 'Academic records could not be loaded. Please try again.' } })
}

module.exports = { requireAcademicUser, requireAcademicStaff, validateAcademicRequest, authorizeAcademicStudent, academicErrorHandler }
