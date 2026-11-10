const { courseCategory } = require('./bachelorProjectService')
const { normalBachelorPlan, offeringMatchesStudent } = require('./normalBachelorPlan')

// Req. 70 lists academic eligibility. Course addition and credit-limit checks belong to Req. 71.
function eligibleOtherCourses(student, term, selection, schedule) {
  const mandatory = new Set(selection.mandatory.map(course => course.id))
  const selected = new Set((schedule?.courses || []).map(course => String(course.courseOffering)))
  return selection.offerings.filter(offering => {
    const course = offering.course
    if (!course || !offering.isPublished || String(offering.term) !== String(term._id)) return false
    if (schedule?.bachelorProject?.season && !courseCategory(course)) return false
    if (mandatory.has(String(course._id)) || selection.completed.has(String(course._id))) return false
    if (!Array.isArray(course.prerequisites) || course.prerequisites.some(id => !selection.completed.has(String(id)))) return false
    if (!Array.isArray(course.offeringSeason) || !course.offeringSeason.includes(term.season)) return false
    const progression = normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester
    if (!Number.isInteger(course.recommendedSemester) || course.recommendedSemester < 1 || course.recommendedSemester > progression) return false
    if (!offeringMatchesStudent(offering, student)) return false
    return typeof (course.courseCode || course.code) === 'string' && typeof course.name === 'string' && Number.isFinite(course.creditHours) && course.creditHours > 0
  }).map(offering => ({
    offeringId: String(offering._id), courseId: String(offering.course._id),
    code: offering.course.courseCode || offering.course.code, name: offering.course.name,
    creditHours: offering.course.creditHours, courseType: offering.course.courseType,
    bachelorCategory: courseCategory(offering.course),
    recommendedSemester: offering.course.recommendedSemester,
    alreadySelected: selected.has(String(offering._id)),
  })).sort((a, b) => a.code.localeCompare(b.code))
}

module.exports = { eligibleOtherCourses }
