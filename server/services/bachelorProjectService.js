// Req. 60 has a narrower humanities list than the catalogue's general 'huma' type.
function courseCategory(course) {
  const name = course.name.trim().toLowerCase()
  if (/^german\b/.test(name) || /^seminar(?:\s|$)/.test(name) ||
      name === 'introduction to management' || name === 'project management') {
    return 'humanities'
  }
  if (course.courseType === 'core') return 'core'
  return null
}

function validateBachelorCourses(courses) {
  if (courses.length > 4) return 'At most four courses may accompany the bachelor project.'
  if (new Set(courses.map(course => String(course._id))).size !== courses.length) {
    return 'The same course cannot be selected twice.'
  }
  let core = 0
  let humanities = 0
  for (const course of courses) {
    const category = courseCategory(course)
    if (category === 'core') core++
    else if (category === 'humanities') humanities++
    else return 'Only core courses and the specified humanities may accompany the project.'
    if (!Number.isFinite(course.creditHours) || course.creditHours <= 0) return 'A selected course has invalid credit hours.'
  }
  if (core > 2) return 'At most two core courses may accompany the bachelor project.'
  if (humanities > 2) return 'At most two humanities may accompany the bachelor project.'
  return null
}

function extraHoursFor(courses) {
  const total = courses.reduce((hours, course) => hours + course.creditHours, 0)
  // Every accompanying course is extra, even when below the normal semester allowance.
  return {
    total,
    approvalStatus: total > 0 ? 'Pending' : 'Not Required',
    paymentStatus: total > 0 ? 'Awaiting Approval' : 'Not Required',
  }
}

function offeringProblem(offering, student, completed) {
  const course = offering.course
  if (!course || !courseCategory(course)) return 'This course type cannot accompany the project.'
  if (!offering.isPublished) return 'This offering is not published.'
  if (completed.has(String(course._id))) return 'Already completed.'
  if ((course.prerequisites || []).some(id => !completed.has(String(id)))) return 'Prerequisites are incomplete.'
  if (!(offering.eligibleGroups || []).some(group => group.major === student.major && group.semester === student.currentSemester)) {
    return "Not offered to this student's major and semester."
  }
  return null
}

module.exports = { courseCategory, validateBachelorCourses, extraHoursFor, offeringProblem }
