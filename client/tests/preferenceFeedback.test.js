import test from 'node:test'
import assert from 'node:assert/strict'
import { preferenceError } from '../src/pages/preferenceFeedback.js'

const failure = (status, data = {}) => ({ response: { status, data } })

test('preference feedback distinguishes loading from an unconfirmed save', () => {
  assert.match(preferenceError({}).headline, /could not confirm whether/)
  assert.match(preferenceError({}, 'load').headline, /could not load/)
  assert.doesNotMatch(preferenceError({}, 'load').headline, /sav/i)
  assert.match(preferenceError(failure(500)).headline, /could not confirm/)
  assert.doesNotMatch(preferenceError(failure(500, { message: 'Database internal error' })).headline, /Database/)
})

test('deadline, expired session and permission restrictions give the correct next step', () => {
  const deadline = preferenceError(failure(403, { message: 'The advising deadline has passed, preferences can no longer be changed' }))
  assert.match(deadline.title, /deadline/)
  assert.match(deadline.headline, /Contact your advisor/)
  assert.equal(deadline.retryable, false)
  assert.match(preferenceError(failure(401)).headline, /Sign in again/)
  assert.equal(preferenceError(failure(401)).retryable, false)
  assert.match(preferenceError(failure(403)).headline, /permission/)
  assert.match(preferenceError(failure(429)).headline, /Wait/)
})

test('validation feedback is readable, deduplicated and placed at the affected section', () => {
  const result = preferenceError(failure(400, { message: 'Invalid preferences', errors: [
    'A day cannot be in both preferredDays and avoidedDays: Monday',
    '"from" must be earlier than "to"', '"from" must be earlier than "to"',
    { path: 'preferredGroups', message: 'Choose an available group.' }, null,
    { path: 'note', message: 'The note is longer than the maximum allowed length.' },
    'A different validation issue.',
  ] }))
  assert.deepEqual(result.fieldErrors.map(error => error.section), ['days', 'times', 'groups', 'note'])
  assert.equal(result.fieldErrors[0].message, 'Choose either Preferred or Avoid for: Monday')
  assert.equal(result.fieldErrors[1].message, 'End time must be later than start time.')
  assert.equal(result.fieldErrors[3].message, 'Keep your note within 500 characters.')
  assert.deepEqual(result.details, ['A different validation issue.'])
  assert.match(result.headline, /highlighted sections/)
})
