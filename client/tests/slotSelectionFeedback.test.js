import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slotAvailabilityMessage } from '../src/features/student-details/slotSelectionFeedback.js'

const slot = (id, values = {}) => ({ id, day: 'Monday', startTime: '09:00', endTime: '11:00', remainingCapacity: 2, selected: false, conflict: null, ...values })

test('Explains when every alternative clashes and keeps partial drafts valid', () => {
  assert.match(slotAvailabilityMessage([slot('a', { conflict: 'Assigned course overlaps' })], 1, []), /All remaining times clash.*incomplete/)
  assert.equal(slotAvailabilityMessage([slot('a', { conflict: 'Clash' }), slot('b')], 1, []), '')
  assert.equal(slotAvailabilityMessage([slot('a', { selected: true, remainingCapacity: 0 })], 1, []), '')
})

test('Explains full sessions, insufficient alternatives and clashes with unsaved choices', () => {
  assert.match(slotAvailabilityMessage([slot('a', { remainingCapacity: 0 })], 1, []), /not enough.*seats/)
  assert.match(slotAvailabilityMessage([slot('a')], 2, []), /not enough/)
  assert.match(slotAvailabilityMessage([slot('a')], 1, [slot('b')]), /All remaining times clash/)
  assert.equal(slotAvailabilityMessage([slot('a')], 1, [slot('a')]), '')
})
