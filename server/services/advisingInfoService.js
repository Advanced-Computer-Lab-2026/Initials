const { calculateAllowance, calculateBachelorEligibility } = require('./advisingEligibility')
const { getWorkflowState } = require('./workflowStatus')
const { bachelorSemesterProblem } = require('./normalBachelorPlan')

async function getAdvisingInfo(student, models, latest) {
  let curriculum = null
  if (student.curriculum) {
    curriculum = await models.Curriculum.findById(student.curriculum).lean()
  }

  const courseIds = new Set()
  if (curriculum) {
    for (const requirement of curriculum.requirements || []) {
      for (const courseId of requirement.courseIds || []) {
        courseIds.add(String(courseId))
      }
    }
  }

  const [courses, results] = await Promise.all([
    models.Course.find({ _id: { $in: [...courseIds] } }).lean(),
    models.CourseResult.find({ student: student._id }).lean(),
  ])

  // Status comes from workflow actions, not the student's stored scheduleStatus.
  const workflow = getWorkflowState(student.studentType, latest?.action)

  return {
    advisingReason: student.advisingReason || 'Not recorded',
    creditHourAllowance: calculateAllowance(student),
    scheduleStatus: workflow.status,
    bachelorEligibility: !bachelorSemesterProblem(student)
      ? calculateBachelorEligibility(curriculum, courses, results)
      : { eligible: false, reason: bachelorSemesterProblem(student), outstandingFailedCourses: [] },
  }
}

module.exports = { getAdvisingInfo }
