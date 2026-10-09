const express = require('express')
const cors = require('cors')
const mongoose = require('mongoose')
const { createAcademicRouter } = require('./routes/academicRoutes')
const walletRoutes = require('./routes/walletRoutes')
const preferenceRoutes = require('./routes/preferenceRoutes')

// The shared integration initializes MongoDB and supplies verified authentication/models.
function createApp({ academicDependencies, clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  isDatabaseReady = () => mongoose.connection.readyState === 1 } = {}) {
  const app = express()
  app.use(cors({ origin: clientOrigin, credentials: true }))
  app.use(express.json())
  app.use('/api/wallet', (req, res, next) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({ message: 'Wallet requires verified authentication before production use' })
    }
    if (!isDatabaseReady()) {
      return res.status(503).json({ message: 'Wallet database is not connected' })
    }
    next()
  }, walletRoutes)
  app.use('/api/preferences', (req, res, next) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({ message: 'Scheduling preferences requires verified authentication before production use' })
    }
    if (!isDatabaseReady()) {
      return res.status(503).json({ message: 'Scheduling preferences database is not connected' })
    }
    next()
  }, preferenceRoutes)
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', academic: academicDependencies ? 'configured' : 'not-configured' })
  })
  if (academicDependencies) {
    if (typeof academicDependencies.getApprovedMandatoryCourseIds !== 'function') {
      throw new TypeError('Shared approved-removal source is required to enable academic routes')
    }
    app.use('/api/academic', createAcademicRouter(academicDependencies))
  } else {
    app.use('/api/academic', (req, res) => {
      res.set('Cache-Control', 'private, no-store').status(503).json({ error: {
        code: 'ACADEMIC_BACKEND_NOT_CONFIGURED',
        message: 'Academic routes need the shared authentication middleware and models.',
      } })
    })
  }
  return app
}

module.exports = { createApp }
