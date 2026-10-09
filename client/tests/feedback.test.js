import test from 'node:test'
import assert from 'node:assert/strict'
import { getErrorMessage } from '../src/utils/feedback.js'

test('feedback uses backend validation details when they are available', () => {
  const error = {
    response: {
      status: 400,
      data: { message: 'Invalid preferences', errors: ['Choose a valid time range.', 'Remove overlapping days.'] },
    },
  }
  assert.equal(
    getErrorMessage(error),
    'Invalid preferences Choose a valid time range. Remove overlapping days.',
  )
})

test('feedback explains network and permission failures clearly', () => {
  assert.equal(
    getErrorMessage({ code: 'ERR_NETWORK' }),
    'Could not reach the server. Check that the backend is running and try again.',
  )
  assert.equal(
    getErrorMessage({ response: { status: 403, data: {} } }),
    'You do not have permission to perform this action.',
  )
})
