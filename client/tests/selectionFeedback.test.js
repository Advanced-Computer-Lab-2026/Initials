import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creditLimitMessage, creditHoursSummary, approvedCreditHours, focusError, readableError, readScheduleResponse } from '../src/features/student-details/selectionFeedback.js'

test('Req 73 totals distinguish standard excess, remaining allowance and bachelor extra hours', () => {
  assert.deepEqual(creditHoursSummary(20, 28), { selected: 20, allowed: 28, extra: 0, remaining: 8 })
  assert.deepEqual(creditHoursSummary(32, 28), { selected: 32, allowed: 28, extra: 4, remaining: 0 })
  assert.deepEqual(creditHoursSummary(28, 28), { selected: 28, allowed: 28, extra: 0, remaining: 0 })
  assert.deepEqual(creditHoursSummary(9, 28, true), { selected: 9, allowed: 28, extra: 9, remaining: 19 })
  assert.deepEqual(creditHoursSummary(0, null), { selected: 0, allowed: null, extra: null, remaining: null })
})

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

test('a two-hour settled increase unlocks a four-credit course when the saved draft has two unused hours', () => {
  const courses = [{ id: 'saved', creditHours: 26 }, { id: 'unchecked', creditHours: 4 }]
  assert.match(creditLimitMessage(courses, 28), /Remove at least 2/)
  const approvals = [{ courses: ['unchecked'], hours: 2 }]
  assert.equal(approvedCreditHours(courses, approvals), 2)
  assert.equal(creditLimitMessage(courses, 28, approvals), '')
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
