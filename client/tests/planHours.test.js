import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchingPlanHoursReview } from '../src/features/group-c/planHours.js'

test('plan submission recognizes only the decision for this exact term, courses and credit totals', () => {
  const review = { term: 'spring', courses: ['a', 'b'], standardHours: 24, totalHours: 26, hours: 2, status: 'Approved' }
  assert.equal(matchingPlanHoursReview([review], 'spring', ['b', 'a'], 24, 26).status, 'Approved')
  assert.equal(matchingPlanHoursReview([review], 'winter', ['a', 'b'], 24, 26), undefined)
  assert.equal(matchingPlanHoursReview([review], 'spring', ['a', 'c'], 24, 26), undefined)
  assert.equal(matchingPlanHoursReview([review], 'spring', ['a', 'b'], 24, 27), undefined)
  assert.equal(matchingPlanHoursReview([review], 'spring', ['a', 'b'], 18, 26), undefined)
  assert.equal(matchingPlanHoursReview([review, { ...review, status: 'Rejected' }], 'spring', ['a', 'b'], 24, 26).status, 'Rejected')
})
