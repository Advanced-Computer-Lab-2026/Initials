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

function projectAttemptProblem(attempts, term) {
  if (attempts.some(attempt => attempt.bachelorProject.outcome === 'passed')) {
    return 'This student has already passed the bachelor project. It cannot be added again.'
  }
  const other = attempts.find(attempt => String(attempt.term?._id || attempt.term) !== String(term._id) && attempt.bachelorProject.outcome !== 'failed')
  if (other) {
    const label = other.term?.season && other.term?.academicYear ? `${other.term.season} ${other.term.academicYear}` : 'another term'
    return `The bachelor project is already scheduled in ${label}. Another attempt is allowed only after a recorded failure.`
  }
  for (const attempt of attempts.filter(attempt => attempt.bachelorProject.outcome === 'failed')) {
    const previousStart = new Date(attempt.term?.termStart).getTime()
    const selectedStart = new Date(term.termStart).getTime()
    if (String(attempt.term?._id || attempt.term) === String(term._id) || !Number.isFinite(previousStart) || !Number.isFinite(selectedStart) || selectedStart <= previousStart) {
      return 'A failed bachelor project may be retaken only in a later Winter or Spring term. Select a later term.'
    }
  }
  return null
}

module.exports = { courseCategory, validateBachelorCourses, extraHoursFor, offeringProblem, projectAttemptProblem }
