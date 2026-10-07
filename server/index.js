const path = require('node:path')
const fs = require('node:fs')
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true })
const { createApp } = require('./app')
const mongoose = require('mongoose')

async function startServer() {
  const integrationPath = path.join(__dirname, 'config', 'academicIntegration.js')
  let academicDependencies
  if (fs.existsSync(integrationPath)) {
    const initializeAcademicIntegration = require(integrationPath)
    if (typeof initializeAcademicIntegration !== 'function') throw new TypeError('Academic integration must export an async initializer')
    academicDependencies = await initializeAcademicIntegration()
    if (!academicDependencies) throw new TypeError('Academic integration must return its dependencies')
  }
  const port = Number(process.env.PORT || 5000)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new TypeError('Invalid server port')
  if (process.env.MONGODB_URI && mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  }
  const app = createApp({ academicDependencies })
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, () => resolve(listener))
    listener.once('error', reject)
  })
  console.log('Backend listening on port ' + server.address().port)
  if (!academicDependencies) console.warn('Academic integration is not configured; academic endpoints return 503.')
  return server
}

if (require.main === module) {
  startServer().catch(() => {
    console.error('Backend startup failed. Check the port and shared academic integration configuration.')
    process.exitCode = 1
  })
}

module.exports = { startServer }
