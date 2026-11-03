require('dotenv').config()

const cors = require('cors')
const express = require('express')
const authRoutes = require('../routes/authRoutes')
const notificationRoutes = require('../routes/notificationRoutes')
const advisorStudentRoutes = require('../routes/advisorStudents')
const studentRoutes = require('../routes/studentRoutes')
const extraHoursRoutes = require('../routes/extraHoursRoutes')

const app = express()

app.use(cors())
app.use(express.json())
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
app.use('/api/auth', authRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/advisor/students', advisorStudentRoutes)
app.use('/api/students', studentRoutes)
app.use('/api/extra-hours', extraHoursRoutes)
app.use((error, _req, res, _next) => {
  console.error(error)
  return res.status(500).json({ message: 'An unexpected server error occurred.' })
})

module.exports = app
