// Models are supplied by the shared backend. No collections or schemas are created here.
const { seasons: SEASONS } = require('../../shared/academicOptions.json')
const ATTEMPTS = ['regular', 'first-makeup', 'second-makeup']
const id = value => String(value)

function academicError(status, code, message) {
  return Object.assign(new Error(message), { status, code, academicError: true })
}

function requireData(condition) {
  if (!condition) throw academicError(409, 'ACADEMIC_DATA_INCOMPLETE', 'Academic records are incomplete. Please contact your coordinator.')
}

function validYear(value) {
  return typeof value === 'string' && /^\d{4}-\d{4}$/.test(value) && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1
}

// Pure, reusable by a later PDF feature. Every result remains a separate row.
function buildTranscript(academicYear, attempts) {
  const selected = attempts.filter(attempt => attempt.academicYear === academicYear)
  return {
    academicYear,
    terms: SEASONS.filter(season => selected.some(attempt => attempt.season === season)).map(season => ({
      season,
      results: selected.filter(attempt => attempt.season === season).sort((a, b) =>
        a.course.code.localeCompare(b.course.code) || a.attemptNumber - b.attemptNumber ||
        ATTEMPTS.indexOf(a.examType) - ATTEMPTS.indexOf(b.examType) || a.id.localeCompare(b.id)),
    })),
  }
}

function createAcademicService(models, { getApprovedMandatoryCourseIds } = {}) {
  for (const name of ['Student', 'User', 'Course', 'Term', 'CourseResult', 'Registration', 'Curriculum']) {
    if (!models?.[name]?.find || !models[name].findOne) throw new TypeError(`Academic feature requires the shared ${name} model`)
  }
  const { Student, User, Course, Term, CourseResult, Registration, Curriculum } = models

  async function findStudent(studentId) {
    const student = await Student.findOne({ _id: studentId })
      .select('_id studentId fullName studentType major currentSemester advisor gpa completedHours curriculum').lean()
    if (!student) throw academicError(404, 'STUDENT_NOT_FOUND', 'Student not found.')
    if (String(student.studentType).toLowerCase() !== 'advising') throw academicError(403, 'FORBIDDEN', 'Academic records are available for advising students only.')
    return student
  }

  async function readRecords(student) {
    const [results, registrations] = await Promise.all([
      CourseResult.find({ student: student._id }).select('_id course term attemptNumber examType finalGrade outcome countsTowardCompletion').lean(),
      Registration.find({ student: student._id, status: 'current' }).select('_id course term').lean(),
    ])
    const termIds = [...new Set([...results, ...registrations].map(row => id(row.term)))]
    const terms = await Term.find({ _id: { $in: termIds } }).select('_id academicYear season').lean()
    const termMap = new Map(terms.map(term => [id(term._id), term]))
    for (const row of [...results, ...registrations]) {
      const term = termMap.get(id(row.term))
      requireData(term && validYear(term.academicYear) && SEASONS.includes(term.season))
    }
    return { results, registrations, termMap }
  }

  async function readCourses(courseIds) {
    const uniqueIds = [...new Set(courseIds.map(id))]
    const courses = await Course.find({ _id: { $in: uniqueIds } }).select('_id code courseCode name creditHours prerequisites offeringSeasons offeringSeason recommendedSemester').lean()
    requireData(courses.length === uniqueIds.length)
    for (const course of courses) {
      course.code = course.code || course.courseCode
      course.offeringSeasons = course.offeringSeasons || course.offeringSeason
      requireData(typeof course.code === 'string' && typeof course.name === 'string' &&
        Number.isFinite(course.creditHours) && course.creditHours >= 0)
    }
    return new Map(courses.map(course => [id(course._id), course]))
  }

  function courseSummary(course) {
    return { id: id(course._id), code: course.code, name: course.name, creditHours: course.creditHours }
  }

  function mapAttempts(results, termMap, courseMap) {
    return results.map(result => {
      requireData(Number.isInteger(result.attemptNumber) && result.attemptNumber > 0 &&
        ATTEMPTS.includes(result.examType) && typeof result.countsTowardCompletion === 'boolean' &&
        ['passed', 'failed', 'incomplete', 'withdrawn', 'exempt'].includes(result.outcome) &&
        (result.finalGrade === null || typeof result.finalGrade === 'string' || Number.isFinite(result.finalGrade)))
      const term = termMap.get(id(result.term))
      return {
        id: id(result._id), course: courseSummary(courseMap.get(id(result.course))),
        academicYear: term.academicYear, season: term.season, attemptNumber: result.attemptNumber,
        examType: result.examType, finalGrade: result.finalGrade, outcome: result.outcome,
        countsTowardCompletion: result.countsTowardCompletion,
      }
    }).sort((a, b) => a.academicYear.localeCompare(b.academicYear) ||
      SEASONS.indexOf(a.season) - SEASONS.indexOf(b.season) ||
      a.course.code.localeCompare(b.course.code) || a.attemptNumber - b.attemptNumber ||
      ATTEMPTS.indexOf(a.examType) - ATTEMPTS.indexOf(b.examType) || a.id.localeCompare(b.id))
  }

  async function academicYears(student) {
    const { termMap } = await readRecords(student)
    return [...new Set([...termMap.values()].map(term => term.academicYear))].sort().reverse()
  }

  async function transcript(student, academicYear) {
    const { results, termMap } = await readRecords(student)
    if (![...termMap.values()].some(term => term.academicYear === academicYear)) {
      throw academicError(404, 'YEAR_NOT_ATTENDED', 'No attendance record exists for this academic year.')
    }
    const selected = results.filter(result => termMap.get(id(result.term)).academicYear === academicYear)
    const courses = await readCourses(selected.map(result => result.course))
    return { student: { id: id(student._id), studentId: student.studentId, fullName: student.fullName },
      ...buildTranscript(academicYear, mapAttempts(selected, termMap, courses)) }
  }

  async function history(student) {
    requireData(student.curriculum && student.major && Number.isInteger(student.currentSemester) && student.currentSemester > 0 &&
      (student.gpa === null || (Number.isFinite(student.gpa) && student.gpa >= 0)) &&
      Number.isFinite(student.completedHours) && student.completedHours >= 0)
    const [records, curriculum, advisor] = await Promise.all([
      readRecords(student),
      Curriculum.findOne({ _id: student.curriculum }).select('_id requirements').lean(),
      student.advisor ? User.findOne({ _id: student.advisor }).select('_id fullName email').lean() : null,
    ])
    requireData(curriculum && Array.isArray(curriculum.requirements) && (!student.advisor || advisor))
    const requiredIds = []
    const keys = new Set()
    for (const requirement of curriculum.requirements) {
      requireData(typeof requirement.key === 'string' && !keys.has(requirement.key) && typeof requirement.label === 'string' &&
        Array.isArray(requirement.courseIds) && Number.isInteger(requirement.requiredCount) && requirement.requiredCount > 0 &&
        requirement.requiredCount <= requirement.courseIds.length)
      keys.add(requirement.key)
      requiredIds.push(...requirement.courseIds.map(id))
    }
    // Overlapping elective pools need the shared curriculum's allocation rules, not a guessed allocation.
    requireData(new Set(requiredIds).size === requiredIds.length)
    const { results, registrations, termMap } = records
    const courses = await readCourses([...requiredIds, ...results.map(row => row.course), ...registrations.map(row => row.course)])
    const attempts = mapAttempts(results, termMap, courses)
    const completedIds = new Set(attempts.filter(row => row.countsTowardCompletion).map(row => row.course.id))
    const currentIds = new Set(registrations.map(row => id(row.course)).filter(courseId => !completedIds.has(courseId)))
    const completedCourses = [...completedIds].map(courseId => ({ ...courseSummary(courses.get(courseId)),
      attempts: attempts.filter(row => row.course.id === courseId) }))
    const currentCourses = [...currentIds].map(courseId => ({ ...courseSummary(courses.get(courseId)),
      terms: [...new Set(registrations.filter(row => id(row.course) === courseId).map(row => id(row.term)))].map(termId => {
        const term = termMap.get(termId)
        return { academicYear: term.academicYear, season: term.season }
      }) }))
    const remainingRequirements = curriculum.requirements.flatMap(requirement => {
      const candidates = requirement.courseIds.map(id)
      const completedCount = candidates.filter(courseId => completedIds.has(courseId)).length
      const currentCount = candidates.filter(courseId => currentIds.has(courseId)).length
      const remainingCount = Math.max(0, requirement.requiredCount - completedCount - currentCount)
      if (!remainingCount) return []
      return [{ key: requirement.key, label: requirement.label, requiredCount: requirement.requiredCount,
        completedCount, currentCount, remainingCount,
        courses: candidates.filter(courseId => !completedIds.has(courseId) && !currentIds.has(courseId)).map(courseId => courses.get(courseId)) }]
    })
    const remaining = remainingRequirements.flatMap(requirement => requirement.courses)
    for (const course of remaining) {
      requireData(Array.isArray(course.prerequisites) && Array.isArray(course.offeringSeasons) &&
        course.offeringSeasons.length > 0 && course.offeringSeasons.every(season => SEASONS.includes(season)))
    }
    const prerequisites = await readCourses(remaining.flatMap(course => course.prerequisites))
    return {
      student: { id: id(student._id), studentId: student.studentId, fullName: student.fullName, major: student.major,
        currentSemester: student.currentSemester, gpa: student.gpa, completedHours: student.completedHours,
        advisor: advisor ? { id: id(advisor._id), fullName: advisor.fullName, email: advisor.email } : null },
      completedCourses, currentCourses,
      remainingRequirements: remainingRequirements.map(requirement => ({ ...requirement,
        courses: requirement.courses.map(course => ({ ...courseSummary(course), offeringSeasons: course.offeringSeasons,
          prerequisites: course.prerequisites.map(courseId => courseSummary(prerequisites.get(id(courseId)))) })) })),
      otherAttempts: attempts.filter(attempt => !completedIds.has(attempt.course.id)),
    }
  }

  async function mandatoryCourses(student) {
    requireData(typeof getApprovedMandatoryCourseIds === 'function')
    requireData(student.curriculum && Number.isInteger(student.currentSemester) && student.currentSemester > 0)
    const [records, curriculum] = await Promise.all([
      readRecords(student),
      Curriculum.findOne({ _id: student.curriculum }).select('_id requirements').lean(),
    ])
    requireData(curriculum && Array.isArray(curriculum.requirements))
    const requiredIds = []
    const unattendedIds = new Set()
    const keys = new Set()
    for (const requirement of curriculum.requirements) {
      requireData(typeof requirement.key === 'string' && !keys.has(requirement.key) &&
        Array.isArray(requirement.courseIds) && Number.isInteger(requirement.requiredCount) && requirement.requiredCount > 0 &&
        requirement.requiredCount <= requirement.courseIds.length)
      keys.add(requirement.key)
      const courseIds = requirement.courseIds.map(id)
      requiredIds.push(...courseIds)
      // If every candidate is required, none is an optional elective choice.
      if (requirement.requiredCount === courseIds.length) {
        for (const courseId of courseIds) unattendedIds.add(courseId)
      }
    }
    requireData(new Set(requiredIds).size === requiredIds.length)
    const { results, registrations } = records
    const allCourseIds = [...new Set([...requiredIds, ...results.map(row => id(row.course)), ...registrations.map(row => id(row.course))])]
    const courseMap = await readCourses(allCourseIds)
    const attempts = mapAttempts(results, records.termMap, courseMap)
    const attemptsByCourse = new Map()
    for (const attempt of attempts) {
      const courseId = attempt.course.id
      if (!attemptsByCourse.has(courseId)) attemptsByCourse.set(courseId, [])
      attemptsByCourse.get(courseId).push(attempt)
    }
    const completedIds = new Set(attempts.filter(attempt => attempt.countsTowardCompletion).map(attempt => attempt.course.id))
    const currentIds = new Set(registrations.map(registration => id(registration.course)))
    const candidateReasons = new Map()
    const addReason = (courseId, reason) => {
      if (!candidateReasons.has(courseId)) candidateReasons.set(courseId, new Set())
      candidateReasons.get(courseId).add(reason)
    }

    for (const [courseId, attempts] of attemptsByCourse) {
      // Re-registration does not remove the mandatory designation of a failed course.
      if (!completedIds.has(courseId) && attempts.some(attempt => attempt.outcome === 'failed')) {
        addReason(courseId, 'failed')
      }
    }
    for (const courseId of unattendedIds) {
      const course = courseMap.get(courseId)
      requireData(course && Number.isInteger(course.recommendedSemester) && course.recommendedSemester > 0)
      if (course.recommendedSemester < student.currentSemester && !attemptsByCourse.has(courseId) &&
        !completedIds.has(courseId) && !currentIds.has(courseId)) addReason(courseId, 'unattended')
    }

    const candidateIds = [...candidateReasons.keys()]
    const approvedIds = await getApprovedMandatoryCourseIds(student, candidateIds)
    requireData(Array.isArray(approvedIds) || approvedIds instanceof Set)
    const approvedSet = new Set([...approvedIds].map(id))
    requireData([...approvedSet].every(courseId => candidateReasons.has(courseId)))
    const candidates = candidateIds.filter(courseId => !approvedSet.has(courseId)).map(courseId => ({
      ...courseSummary(courseMap.get(courseId)),
      reasons: [...candidateReasons.get(courseId)].sort(),
    })).sort((a, b) => a.code.localeCompare(b.code))
    return { student: { id: id(student._id), studentId: student.studentId, fullName: student.fullName }, candidates }
  }

  return { findStudent, history, academicYears, transcript, mandatoryCourses }
}

module.exports = { createAcademicService, buildTranscript, academicError, validYear }
