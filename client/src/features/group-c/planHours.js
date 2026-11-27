export function matchingPlanHoursReview(reviews = [], termId, courses, standardHours, totalHours) {
  const key = courses.map(String).sort().join(',')
  return [...reviews].reverse().find(review => String(review.term) === termId
    && review.courses.length === courses.length && review.courses.map(String).sort().join(',') === key
    && review.standardHours === standardHours && review.totalHours === totalHours)
}
