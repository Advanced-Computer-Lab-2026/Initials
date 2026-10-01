const AdvisingStudent = require('../models/AdvisingStudent')

async function listAdvisingStudents(_req, res, next) {
  try {
    const students = await AdvisingStudent.find()
      .select('studentId fullName email major assignedAdvisor workflowStatus blockingStep workflowUpdatedAt')
      .sort({ fullName: 1, studentId: 1 })
      .lean()

    return res.json({ students })
  } catch (error) {
    return next(error)
  }
}

module.exports = { listAdvisingStudents }
