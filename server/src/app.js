require('dotenv').config()

const cors = require('cors')
const express = require('express')
const authRoutes = require('../routes/authRoutes')
const notificationRoutes = require('../routes/notificationRoutes')
const advisorStudentRoutes = require('../routes/advisorStudents')
const studentRoutes = require('../routes/studentRoutes')
const calendarRoutes = require('../routes/calendarRoutes')
const { protect, authorizeRoles } = require('../middleware/authMiddleware')
const termRoutes = require('../routes/termRoutes')
const courseRoutes = require('../routes/courseRoutes')
const offeringRoutes = require('../routes/offeringRoutes')
const userRoutes = require('../routes/userRoutes')
const instructorRoutes = require('../routes/instructorRoutes')
const { createAcademicRouter } = require('../routes/academicRoutes')
const graduationPlanRoutes = require('../routes/graduationPlanRoutes')

const academicModels = {
  Student: require('../models/Student'),
  User: require('../models/User'),
  Course: require('../models/Course'),
  Term: require('../models/Term'),
  CourseResult: require('../models/CourseResult'),
  Registration: require('../models/Registration'),
  Curriculum: require('../models/Curriculum'),
}
const extraHoursRoutes = require('../routes/extraHoursRoutes')

const app = express()

app.use(cors())
app.post('/api/payments/gateway/webhook', express.raw({ type: 'application/json' }), require('../routes/extraHoursPayments').webhook)
app.use(express.json())
app.use('/api/extra-hours/payments', require('../routes/extraHoursPayments').router)
app.use('/api/extra-hours/financial-records', require('../routes/extraHoursFinancialRecords'))
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
app.use('/api/auth', authRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/mandatory-removals', require('../routes/mandatoryRemovalRoutes'))
app.use('/api', require('../routes/exitExamRoutes'))
// Review list for exit exam requests (coordinator: all, advisor: own).
app.use('/api/exit-exam-requests', require('../routes/exitExamListRoutes'))
app.use('/api/graduation-plans', graduationPlanRoutes)
// Elective & career path recommendation: /api/career-paths and /api/career/...
app.use('/api', require('../routes/careerRoutes'))

app.use('/api/graduation-plans', require('../routes/graduationPlanDraftRoutes'))
app.use('/api/advisor/students', advisorStudentRoutes)
app.use('/api/advising-info', require('../routes/advisingInfoRoutes'))
app.use('/api/bachelor-projects', require('../routes/bachelorProjectRoutes'))
app.use('/api/advising-drafts', require('../routes/advisingDraftRoutes'))
app.use('/api/advising-slot-requests', require('../routes/advisingSlotRequestRoutes'))
// Schedule routes share the /api/students prefix; unmatched paths fall through to studentRoutes.
app.use('/api/students', require('../routes/studentScheduleRoutes'))
app.use('/api/students', studentRoutes)
app.use('/api/extra-hours', extraHoursRoutes)
app.use('/api/calendar', calendarRoutes)
app.use('/api/schedule-lookups', require('../routes/scheduleLookupRoutes'))
app.use('/api/lecture-groups', require('../routes/lectureGroupRoutes'))
app.use('/api/schedule-templates', require('../routes/scheduleTemplateRoutes'))
app.use('/api/advisors', require('../routes/advisorRoutes'))
app.use('/api/teaching', require('../routes/teachingRoutes'))
app.use('/api/course-projects', require('../routes/courseProjectRoutes'))
app.use('/api/jta', require('../routes/jtaRoutes'))
app.use('/api/swap-requests', require('../routes/swapRequestRoutes'))
app.use('/api/rooms', require('../routes/roomRoutes'))
app.use('/api/wallet', require('../routes/walletRoutes'))
app.use('/api/preferences', require('../routes/preferenceRoutes'))
app.use('/api/slot-change-requests', require('../routes/slotChangeRequestRoutes'))
app.use('/api/evaluations', require('../routes/evaluationRoutes'))
app.use('/api/academic', createAcademicRouter({
  models: academicModels,
  authenticate: protect,
  getApprovedMandatoryCourseIds: require('../services/advisingApprovals').getApprovedMandatoryCourseIds,
}))

const adminOnly = [protect, authorizeRoles('administrator')]
app.use('/api/users', adminOnly, userRoutes)
app.use('/api/instructors', adminOnly, instructorRoutes)
app.use('/api/terms', adminOnly, termRoutes)
app.use('/api/courses', adminOnly, courseRoutes)
app.use('/api/offerings', adminOnly, offeringRoutes)

app.use((error, _req, res, _next) => {
  console.error(error)
  return res.status(500).json({ message: 'An unexpected server error occurred.' })
})

module.exports = app
