const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

// Execute the real bootstrap with an in-memory integration module, without writing
// shared models/config files or reading credentials from the developer's .env.
function loadStartup(initializer) {
  const indexPath = path.resolve(__dirname, '../index.js')
  const realRequire = createRequire(indexPath)
  const module = { exports: {} }
  const localRequire = name => {
    if (name === 'dotenv') return { config() {} }
    if (name === 'node:fs') return { existsSync: () => initializer !== undefined }
    if (name.endsWith('academicIntegration.js')) return initializer
    return realRequire(name)
  }
  vm.runInNewContext(fs.readFileSync(indexPath, 'utf8'), {
    require: localRequire, module, __dirname: path.dirname(indexPath),
    process: { env: { PORT: '0' } }, console: { log() {}, warn() {}, error() {} },
  })
  return module.exports.startServer
}

test('bootstrap awaits shared initialization and mounts authenticated academic routes', async t => {
  let initialized = false
  let authenticated = false
  const models = Object.fromEntries(['Student', 'User', 'Course', 'Term', 'CourseResult', 'Registration', 'Curriculum']
    .map(name => [name, { find() { throw new Error('Unexpected query') }, findOne() { throw new Error('Unexpected query') } }]))
  const start = loadStartup(async () => {
    await Promise.resolve()
    initialized = true
    return { models, getApprovedMandatoryCourseIds: async () => [],
      authenticate(req, res, next) { authenticated = true; next() } }
  })
  const server = await start()
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  assert.equal(initialized, true)
  const base = `http://127.0.0.1:${server.address().port}`
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok', academic: 'configured' })
  assert.equal((await fetch(`${base}/api/academic/students/me/history`)).status, 401)
  assert.equal(authenticated, true)
})

test('bootstrap rejects invalid or failed integration instead of silently running an incomplete module', async () => {
  await assert.rejects(loadStartup({})(), /initializer/)
  await assert.rejects(loadStartup(async () => null)(), /dependencies/)
  await assert.rejects(loadStartup(async () => { throw new Error('Connection failed') })(), /Connection failed/)
})
