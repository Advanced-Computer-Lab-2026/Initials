import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creditLimitMessage, focusError, readableError, readScheduleResponse } from '../src/features/student-details/selectionFeedback.js'

test('Scheduling responses explain an unavailable backend and incomplete replies without assuming a save failed', async () => {
  await assert.rejects(readScheduleResponse(new Response('', { status: 502 })), /backend is running.*check whether it succeeded/)
  await assert.rejects(readScheduleResponse(new Response('')), /check whether your change was saved/)
  await assert.rejects(readScheduleResponse(new Response('<html>error</html>', { status: 500 })), /incomplete response/)
  assert.deepEqual(await readScheduleResponse(Response.json({ message: 'Required courses must stay selected.' }, { status: 409 })), { message: 'Required courses must stay selected.' })
  assert.deepEqual(await readScheduleResponse(Response.json({ schedule: { status: 'Draft' } })), { schedule: { status: 'Draft' } })
})

test('Credit selection feedback distinguishes the exact limit, approved hours and probation', () => {
  const courses = [{ id: 'required', creditHours: 28 }, { id: 'optional', creditHours: 4 }]
  assert.equal(creditLimitMessage(courses.slice(0, 1), 28), '')
  assert.match(creditLimitMessage(courses, 28), /selected 32.*limit is 28.*Remove at least 4/)
  assert.equal(creditLimitMessage(courses, 28, [{ courses: ['optional'], hours: 4 }]), '')
  assert.match(creditLimitMessage(courses, 28, [{ courses: ['unrelated'], hours: 4 }]), /limit is 28/)
  assert.match(creditLimitMessage([{ id: 'required', creditHours: 22 }], 21, [], false), /cannot receive extra hours/)
})

test('Duplicate approvals cannot hide an excess selection and the overall cap remains 34', () => {
  const courses = [{ id: 'required', creditHours: 30 }, { id: 'optional', creditHours: 6 }]
  const approvals = [{ courses: ['optional'], hours: 6 }, { courses: ['optional'], hours: 6 }]
  assert.match(creditLimitMessage(courses, 28, approvals), /limit is 34/)
  assert.match(creditLimitMessage(courses, null), /allowance is unavailable/)
})

test('Save errors scroll into view and receive keyboard focus', () => {
  const original = globalThis.requestAnimationFrame
  const calls = []
  globalThis.requestAnimationFrame = callback => callback()
  try {
    focusError({ current: { scrollIntoView: options => calls.push(['scroll', options.block]), focus: options => calls.push(['focus', options.preventScroll]) } })
    assert.deepEqual(calls, [['scroll', 'center'], ['focus', true]])
    assert.match(readableError(new Error('Failed to fetch')), /Could not reach the server/)
  } finally {
    if (original === undefined) delete globalThis.requestAnimationFrame
    else globalThis.requestAnimationFrame = original
  }
})
