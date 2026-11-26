import test from 'node:test'
import assert from 'node:assert/strict'
import { scheduleUnavailableReason } from '../src/pages/dashboard/scheduleAvailability.js'

test('missing schedules and schedules not yet shared are normal waiting states', () => {
  assert.equal(scheduleUnavailableReason({ status: 404, body: { message: 'No schedule is available for this student and term' } }), 'not-assigned')
  assert.equal(scheduleUnavailableReason({ status: 404, message: 'No processed schedule is available for this student and term.' }), 'not-assigned')
  assert.equal(scheduleUnavailableReason({ status: 404, body: { message: 'Your schedule is not ready for review yet' } }), 'not-ready')
})

test('real loading and authorization failures are not hidden as missing schedules', () => {
  for (const error of [
    { status: 404, message: 'Student not found' },
    { status: 404, message: 'Route not found' },
    { status: 403, message: 'Access denied' },
    { status: 500, message: 'No schedule is available for this student and term' },
    { status: 0, message: 'Could not reach the server' },
  ]) assert.equal(scheduleUnavailableReason(error), null)
})
