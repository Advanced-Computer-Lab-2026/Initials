const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createApp } = require('../app')
const SchedulingPreference = require('../models/SchedulingPreference')

async function start(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  return `http://127.0.0.1:${server.address().port}`
}

test('preferences frontend helper reads and saves through backend routes and real schema validation', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-07T12:00:00Z').getTime() })
  let saved = null
  t.mock.method(SchedulingPreference, 'findOne', async filter => {
    assert.equal(String(filter.student), '64b7f0c2a1d3e4f5a6b7c8d9')
    return saved
  })
  t.mock.method(SchedulingPreference.prototype, 'save', async function () {
    await this.validate()
    saved = this
    return this
  })
  const base = await start(t, { isDatabaseReady: () => true })
  const { default: axios } = await import('../../client/node_modules/axios/index.js')
  const create = axios.create.bind(axios)
  // Node has no browser origin; supply that origin while preserving real HTTP.
  t.mock.method(axios, 'create', options => create({ ...options, baseURL: new URL(options.baseURL, base).href }))
  const { getMyPreferences, saveMyPreferences } = await import('../../client/src/api/preferences.js')
  assert.deepEqual(await getMyPreferences(), { preferences: null })
  const response = await saveMyPreferences({ preferredDays: ['Monday'], note: 'Morning classes',
    student: '000000000000000000000099', unknownField: 'ignored' })
  assert.equal(response.preferences.student, '64b7f0c2a1d3e4f5a6b7c8d9')
  assert.deepEqual(response.preferences.preferredDays, ['Monday'])
  assert.equal(response.preferences.unknownField, undefined)
  assert.equal((await getMyPreferences()).preferences.note, 'Morning classes')
  await assert.rejects(saveMyPreferences({ avoidedDays: ['Monday'] }), error => error.response.status === 400)
  await assert.rejects(saveMyPreferences({ preferredTimeRanges: [{ from: '15:00', to: '09:00' }] }),
    error => error.response.status === 400)
})

test('preferences preserve login, staff permissions and deadline restrictions', async t => {
  t.mock.method(SchedulingPreference, 'findOne', async () => null)
  const base = await start(t, { isDatabaseReady: () => true })
  const headers = { 'x-fake-user-id': '64b7f0c2a1d3e4f5a6b7c8d9', 'x-fake-role': 'student' }
  assert.equal((await fetch(`${base}/api/preferences/me`)).status, 401)
  assert.equal((await fetch(`${base}/api/preferences/${headers['x-fake-user-id']}`, { headers })).status, 403)
  for (const role of ['advisor', 'coordinator']) {
    const staffHeaders = { ...headers, 'x-fake-role': role }
    assert.equal((await fetch(`${base}/api/preferences/${headers['x-fake-user-id']}`, { headers: staffHeaders })).status, 200)
    assert.equal((await fetch(`${base}/api/preferences/invalid`, { headers: staffHeaders })).status, 400)
    assert.equal((await fetch(`${base}/api/preferences/me`, { method: 'PUT', headers: staffHeaders })).status, 403)
  }
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-01T00:00:00Z').getTime() })
  const expired = await fetch(`${base}/api/preferences/me`, { method: 'PUT', headers })
  assert.equal(expired.status, 403)
  assert.match((await expired.json()).message, /deadline/)
})

test('preferences return configuration errors without a database or production authentication', async t => {
  const base = await start(t, { isDatabaseReady: () => false })
  assert.equal((await fetch(`${base}/api/preferences/me`)).status, 503)
  const previous = process.env.NODE_ENV
  t.after(() => { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous })
  process.env.NODE_ENV = 'production'
  const productionBase = await start(t, { isDatabaseReady: () => true })
  const response = await fetch(`${productionBase}/api/preferences/me`)
  assert.equal(response.status, 503)
  assert.match((await response.json()).message, /verified authentication/)
})
