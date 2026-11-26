const { PROBATION_GPA } = require('../config/extraHours')

// Req. 59: calculate allowances on the server so every staff view uses the same rules.
function calculateAllowance(student) {
  const semester = student.currentSemester
  let standardHours = null

  if (Number.isInteger(semester)) {
    if (semester >= 8) standardHours = 24
    else if (semester === 7) standardHours = 28
    else if (semester >= 5) standardHours = 30
    else if (semester >= 3) standardHours = 34
  }

  const validGpa = Number.isFinite(student.gpa) && student.gpa >= 0.7 && student.gpa <= 5
  let probation = null
  let increaseAllowed = null
  let allowedHours = null
  let explanation = 'Standard semester allowance.'

  if (validGpa) {
    probation = student.gpa >= PROBATION_GPA
    increaseAllowed = !probation
  }

  if (standardHours === null) {
    explanation = 'No allowance is specified for this semester.'
  } else if (!validGpa) {
    explanation = 'A valid GPA is required to calculate the allowance.'
  } else if (probation) {
    // Reduce by 25%, then round the remaining allowance up.
    allowedHours = Math.ceil(standardHours * 0.75)
    explanation = 'Probation: 25% reduction, rounded up. No increase is allowed.'
  } else {
    allowedHours = standardHours
  }

  return { standardHours, probation, allowedHours, increaseAllowed, explanation }
}

function isRpw(course) {
  const code = String(course.courseCode || course.code || '').replace(/\s+/g, '').toUpperCase()
  return code === 'RPW401' || course.name.trim().toLowerCase() === 'research paper writing'
}

function isEnglish(course) {
  // Only these four courses belong to the English completion requirement.
  const code = String(course.courseCode || course.code || '').replace(/\s+/g, '').toUpperCase()
  const name = course.name.trim().toLowerCase()
  return ['AS102', 'SM101', 'CPS402', 'RPW401'].includes(code) ||
    ['english for academic purposes', 'scientific methods', 'communication and presentation skills', 'research paper writing'].includes(name)
}

function unknownEligibility(reason) {
  return { eligible: null, reason: `Eligibility cannot be determined: ${reason}`, outstandingFailedCourses: [] }
}

function calculateBachelorEligibility(curriculum, courses, results) {
  if (!curriculum?.requirements?.length) {
    return unknownEligibility('curriculum is missing.')
  }

  const completedIds = new Set()
  const failedIds = new Set()
  for (const result of results) {
    const courseId = String(result.course)
    if (result.countsTowardCompletion === true && ['passed', 'exempt'].includes(result.outcome)) {
      completedIds.add(courseId)
    }
    if (result.outcome === 'failed') failedIds.add(courseId)
  }

  const checkedIds = new Set()
  const outstandingFailedCourses = []
  let hasRpw = false
  let englishIncomplete = false
  let otherIncomplete = false

  for (const requirement of curriculum.requirements) {
    const courseIds = (requirement.courseIds || []).map(String)
    const requiredCount = requirement.requiredCount
    if (!Number.isInteger(requiredCount) || requiredCount < 1 || requiredCount > courseIds.length) {
      return unknownEligibility('curriculum requirements are incomplete or overlap.')
    }

    const requiredCourses = []
    for (const courseId of courseIds) {
      const course = courses.find(course => String(course._id) === courseId)
      if (!course || checkedIds.has(courseId)) {
        return unknownEligibility('curriculum requirements are incomplete or overlap.')
      }
      checkedIds.add(courseId)
      if (!Number.isInteger(course.recommendedSemester) || course.recommendedSemester < 1) {
        return unknownEligibility('course semester is missing.')
      }
      requiredCourses.push(course)
    }

    const earlyCourses = requiredCourses.filter(course => course.recommendedSemester <= 6 || isEnglish(course))
    if (earlyCourses.length === 0) continue

    const hasEnglish = requiredCourses.some(isEnglish)
    // Elective choices crossing semesters or English requirements need allocation rules.
    if (earlyCourses.length !== requiredCourses.length || (requiredCourses.length > requiredCount && hasEnglish)) {
      return unknownEligibility('curriculum allocation needs clarification.')
    }
    if (requiredCourses.some(isRpw)) hasRpw = true

    const completedCount = courseIds.filter(id => completedIds.has(id)).length
    const remainingCount = requiredCount - completedCount
    if (remainingCount <= 0) continue

    if (requiredCourses.some(course => isEnglish(course) && !completedIds.has(String(course._id)))) englishIncomplete = true

    // A later pass clears earlier failures. Repeated failures count as one course.
    const failedCourses = requiredCourses.filter(course => {
      const id = String(course._id)
      return !completedIds.has(id) && failedIds.has(id)
    })
    if (failedCourses.length < remainingCount) otherIncomplete = true

    for (const course of failedCourses.slice(0, remainingCount)) {
      outstandingFailedCourses.push({
        id: String(course._id),
        code: course.courseCode || course.code,
        name: course.name,
      })
    }
  }

  if (!hasRpw) return unknownEligibility('RPW is not identified in the curriculum.')

  let eligible = false
  let reason
  if (englishIncomplete) {
    reason = 'All English courses, including RPW, must be completed.'
  } else if (otherIncomplete) {
    reason = 'Required courses from semesters 1-6 remain incomplete beyond the failed-course exception.'
  } else if (outstandingFailedCourses.length > 2) {
    reason = 'More than two failed courses from semesters 1-6 remain.'
  } else {
    eligible = true
    reason = 'All required courses from semesters 1-6 and all English courses including RPW are complete.'
    if (outstandingFailedCourses.length > 0) {
      reason = 'All English courses are complete; only one or two failed courses from semesters 1-6 remain.'
    }
  }

  return { eligible, reason, outstandingFailedCourses }
}

module.exports = { calculateAllowance, calculateBachelorEligibility }
