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

test('PDF requests preserve session authentication and return a PDF Blob', async t => {
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/academic/students/me/transcripts/2024-2025/pdf')
    assert.equal(options.credentials, 'include')
    assert.equal(options.headers.Accept, 'application/pdf')
    assert.equal(options.signal, controller.signal)
    return new Response('%PDF-test', { headers: { 'content-type': 'application/pdf' } })
  })
  const blob = await fetchAcademic('students/me/transcripts/2024-2025/pdf', { responseType: 'blob', signal: controller.signal })
  assert.equal(blob.type, 'application/pdf')
  assert.equal(await blob.text(), '%PDF-test')
})

test('PDF requests reject permission failures, HTML fallbacks, and unexpected JSON', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: 'Forbidden' } }, { status: 403 }))
  await assert.rejects(fetchAcademic('test/pdf', { responseType: 'blob' }), /permission/)
  globalThis.fetch.mock.mockImplementation(async () => new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }))
  await assert.rejects(fetchAcademic('test/pdf', { responseType: 'blob' }), /unavailable/)
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ data: {} }))
  await assert.rejects(fetchAcademic('test/pdf', { responseType: 'blob' }), /unavailable/)
})
