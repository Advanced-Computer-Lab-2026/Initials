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

test('timeouts and incomplete responses explain recovery without implying an action failed', () => {
  assert.match(getErrorMessage({ code: 'ECONNABORTED' }), /Check its status before trying again/)
  assert.match(getErrorMessage(new SyntaxError('Unexpected end of JSON input')), /incomplete response/)
  assert.match(getErrorMessage(new TypeError('Failed to fetch')), /Could not reach the server/)
  assert.equal(getErrorMessage('Choose a valid term.'), 'Choose a valid term.')
  assert.equal(getErrorMessage({ response: { status: 503, data: { message: 'Payments are temporarily unavailable.' } } }), 'Payments are temporarily unavailable.')
})
