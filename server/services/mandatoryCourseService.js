function incompleteRecords() {
  return Object.assign(new Error('Academic records are incomplete. Please contact your coordinator.'), { status: 409, code: 'ACADEMIC_DATA_INCOMPLETE', academicError: true })
}

// Req. 61 and 63 use the same failed/unattended designation.
function buildMandatoryCandidates(student, curriculum, courses, results, registrations, approvedIds = []) {
  if (!curriculum || !Array.isArray(curriculum.requirements) || !Number.isInteger(student.currentSemester) || student.currentSemester < 1) throw incompleteRecords()
  const byId = new Map(courses.map(course => [String(course._id), course]))
  const required = new Set()
  const unattended = new Set()
  const keys = new Set()
  for (const requirement of curriculum.requirements) {
    const ids = (requirement.courseIds || []).map(String)
    if (!requirement.key || keys.has(requirement.key) || !Number.isInteger(requirement.requiredCount) || requirement.requiredCount < 1 || requirement.requiredCount > ids.length) throw incompleteRecords()
    keys.add(requirement.key)
    for (const id of ids) {
      if (required.has(id) || !byId.has(id)) throw incompleteRecords()
      required.add(id)
      if (requirement.requiredCount === ids.length) unattended.add(id)
    }
  }
  const completed = new Set(results.filter(row => row.countsTowardCompletion).map(row => String(row.course)))
  const attempted = new Set(results.map(row => String(row.course)))
  const current = new Set(registrations.map(row => String(row.course)))
  const removed = new Set([...approvedIds].map(String))
  const reasons = new Map()
  for (const row of results) {
    const id = String(row.course)
    if (row.outcome === 'failed' && !completed.has(id)) reasons.set(id, ['failed'])
  }
  for (const id of unattended) {
    const course = byId.get(id)
    if (!Number.isInteger(course.recommendedSemester) || course.recommendedSemester < 1) throw incompleteRecords()
    if (course.recommendedSemester < student.currentSemester && !attempted.has(id) && !current.has(id)) reasons.set(id, ['unattended'])
  }
  return [...reasons].filter(([id]) => !removed.has(id)).map(([id, reasons]) => {
    const course = byId.get(id)
    if (!course || typeof (course.courseCode || course.code) !== 'string' || typeof course.name !== 'string' || !Number.isFinite(course.creditHours) || course.creditHours < 0) throw incompleteRecords()
    return { id, code: course.courseCode || course.code, name: course.name, creditHours: course.creditHours, reasons }
  }).sort((a, b) => a.code.localeCompare(b.code))
}

module.exports = { buildMandatoryCandidates, incompleteRecords }
