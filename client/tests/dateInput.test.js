import test from 'node:test'
import assert from 'node:assert/strict'
import { isCompleteDate, readDateBox } from '../src/components/dateInput.js'

// These cover the rule for WHEN a date box may update the address. The bug itself (a box that loses what is
// typed) needs a real browser to see, so it is checked by hand; see the steps given with the fix.

test('a finished date is a real calendar day with a four-digit year', () => {
  for (const date of ['2026-11-05', '2026-01-01', '2028-02-29', '1999-12-31']) assert.equal(isCompleteDate(date), true, date)
})

test('typing a year digit by digit is never taken for a finished date', () => {
  // The browser reports these in turn while 2026 is typed into the year part.
  for (const partial of ['0002-11-05', '0020-11-05', '0202-11-05']) assert.equal(isCompleteDate(partial), false, partial)
  assert.equal(isCompleteDate('2026-11-05'), true)
})

test('dates that are not real, or not written like 2026-11-05, are not finished', () => {
  for (const bad of ['2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '20261-11-05', '2026-1-5', '05/11/2026', 'abc', '', null, undefined]) {
    assert.equal(isCompleteDate(bad), false, String(bad))
  }
})

test('a finished date, picked from the calendar or typed, is applied', () => {
  assert.deepEqual(readDateBox({ value: '2026-11-05', badInput: false }), { kind: 'apply', value: '2026-11-05' })
})

test('an emptied box clears the filter', () => {
  assert.deepEqual(readDateBox({ value: '', badInput: false }), { kind: 'clear' })
})

test('a half-typed date waits: the browser reports it as an empty value, which is not the same as cleared', () => {
  assert.deepEqual(readDateBox({ value: '', badInput: true }), { kind: 'wait' })
})

test('a year still being typed waits instead of applying a date in the year 2 or 202', () => {
  for (const value of ['0002-11-05', '0020-11-05', '0202-11-05', '20261-11-05']) {
    assert.deepEqual(readDateBox({ value, badInput: false }), { kind: 'wait' }, value)
  }
})
