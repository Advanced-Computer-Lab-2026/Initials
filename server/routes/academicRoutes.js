const express = require('express')
const { createAcademicService } = require('../services/academicService')
const { createAcademicController } = require('../controllers/academicController')
const { requireAcademicUser, requireAcademicStaff, validateAcademicRequest, authorizeAcademicStudent, academicErrorHandler } = require('../middleware/academicAccess')

function createAcademicRouter({ models, authenticate, getApprovedMandatoryCourseIds }) {
  if (typeof authenticate !== 'function') throw new TypeError('Verified shared authentication middleware is required')
  const service = createAcademicService(models, { getApprovedMandatoryCourseIds })
  const controller = createAcademicController(service)
  const router = express.Router()
  router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next() })
  router.use(authenticate, requireAcademicUser)
  const access = [validateAcademicRequest, authorizeAcademicStudent(service)]
  router.get('/students/:studentId/mandatory-courses', requireAcademicStaff, ...access, controller.mandatoryCourses)
  router.get('/students/:studentId/history', ...access, controller.history)
  router.get('/students/:studentId/academic-years', ...access, controller.academicYears)
  router.get('/students/:studentId/transcripts/:academicYear/pdf', ...access, controller.transcriptPdf)
  router.get('/students/:studentId/transcripts/:academicYear', ...access, controller.transcript)
  router.use(academicErrorHandler)
  return router
}

module.exports = { createAcademicRouter }
