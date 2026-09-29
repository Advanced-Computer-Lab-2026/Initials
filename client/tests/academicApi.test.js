import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchAcademic } from '../src/features/academic/academicApi.js'

test('academic requests send session cookies and preserve cancellation', async t => {
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/academic/students/me/history')
    assert.equal(options.credentials, 'include')
    assert.equal(options.signal, controller.signal)
    assert.equal(options.headers.Accept, 'application/json')
    return Response.json({ data: { completedCourses: [] } })
  })
  assert.deepEqual(await fetchAcademic('students/me/history', { signal: controller.signal }), { completedCourses: [] })
})

test('authorization errors have useful messages without exposing server details', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'internal details' } }, { status: 401 }))
  await assert.rejects(fetchAcademic('students/me/history'), /Please sign in/)
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ error: { message: 'internal details' } }, { status: 403 }))
  await assert.rejects(fetchAcademic('students/me/history'), /do not have permission/)
})

test('an HTML fallback or missing API payload is an error, not empty academic history', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Application</html>', { headers: { 'content-type': 'text/html' } }))
  await assert.rejects(fetchAcademic('students/me/history'), /unavailable/)
  globalThis.fetch.mock.mockImplementation(async () => Response.json({}))
  await assert.rejects(fetchAcademic('students/me/history'), /unavailable/)
})

test('incomplete academic records surface the safe API error', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'Academic records are incomplete.' } }, { status: 409 }))
  await assert.rejects(fetchAcademic('students/me/history'), /Academic records are incomplete/)
})
