const sameCourses = (a, b) => a.length === b.length && a.map(String).sort().join(',') === b.map(String).sort().join(',');

function matchingReview(reviews = [], term, courses, standardHours, totalHours) {
  return [...reviews].reverse().find(review => String(review.term) === String(term)
    && sameCourses(review.courses, courses)
    && review.standardHours === standardHours && review.totalHours === totalHours);
}

module.exports = { sameCourses, matchingReview };
