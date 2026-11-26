function normalBachelorPlan(student) {
  if (student.studentType !== 'Normal') return null
  const projectSemester = student.bachelorSemester ?? (student.currentSemester === 10 ? 10 : 8)
  const courseworkSemester = 10
  const courseworkNow = [8, 10].includes(student.currentSemester) && projectSemester !== student.currentSemester
  return {
    projectSemester, courseworkSemester, currentSemester: student.currentSemester,
    curriculumSemester: courseworkNow ? courseworkSemester : student.currentSemester,
    courseworkNow,
    projectNow: [8, 10].includes(student.currentSemester) && projectSemester === student.currentSemester,
  }
}

function bachelorSemesterProblem(student) {
  const semesters = student.studentType === 'Normal' ? [8, 10] : [8, 9, 10]
  if (semesters.includes(student.currentSemester)) return null
  return student.studentType === 'Normal'
    ? 'Normal students may take the bachelor project only in semester 8 or 10.'
    : 'The bachelor project may be taken only in semesters 8, 9 or 10.'
}

function offeringMatchesStudent(offering, student) {
  const plan = normalBachelorPlan(student)
  const semester = plan?.curriculumSemester ?? student.currentSemester
  if (plan?.courseworkNow) return offering.course?.recommendedSemester === plan.courseworkSemester && (offering.eligibleGroups || []).some(group => group.major === student.major && group.semester === semester)
  const courseSemester = offering.course?.recommendedSemester
  if (!Number.isInteger(semester) || !Number.isInteger(courseSemester) || courseSemester < 1) return false
  // Keep explicitly permitted earlier-course retakes; later-course access follows parity.
  if (courseSemester <= semester && (offering.eligibleGroups || []).some(group => group.major === student.major && group.semester === semester)) return true
  if (semester % 2 !== courseSemester % 2) return false
  return (offering.eligibleGroups || []).some(group => group.major === student.major && Number.isInteger(group.semester) && group.semester % 2 === semester % 2)
}

// Planning and normal draft mutations share this write, so a concurrent plan change cannot use stale eligibility.
async function lockNormalPlan(student, session) {
  if (student.studentType !== 'Normal') return
  const Student = require('../models/Student')
  const result = await Student.updateOne({
    _id: student._id,
    bachelorSemester: student.bachelorSemester ?? { $exists: false },
  }, { $inc: { __v: 1 } }, { session })
  if (result.matchedCount !== 1) throw Object.assign(new Error('The bachelor semester choice changed. Reload the student before continuing.'), { status: 409 })
}

module.exports = { normalBachelorPlan, bachelorSemesterProblem, offeringMatchesStudent, lockNormalPlan }
