const express = require('express')
const cors = require('cors')
const { createAcademicRouter } = require('./routes/academicRoutes')

// The shared integration initializes MongoDB and supplies verified authentication/models.
function createApp({ academicDependencies, clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173' } = {}) {
  const app = express()
  app.use(cors({ origin: clientOrigin, credentials: true }))
  app.use(express.json())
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
