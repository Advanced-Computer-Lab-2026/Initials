const mongoose = require('mongoose')

// Read the approval collections already used by the shared application. Never create approvals here.
async function getApprovedMandatoryCourseIds(student, candidateIds, { session } = {}) {
  const ids = candidateIds.map(id => new mongoose.Types.ObjectId(String(id)))
  const rows = await mongoose.connection.collection('mandatoryremovalrequests').find({
    student: { $in: [student._id, String(student._id)] },
    course: { $in: [...ids, ...candidateIds.map(String)] }, status: { $in: ['Approved', 'approved'] },
  }, { session }).project({ course: 1 }).toArray()
  return rows.map(row => String(row.course))
}

async function getExtraHoursApprovals(student, termId, { session } = {}) {
  return mongoose.connection.collection('extrahoursapprovals').find({
    student: { $in: [student._id, String(student._id)] },
    term: { $in: [new mongoose.Types.ObjectId(String(termId)), String(termId)] }, status: { $in: ['approved', 'Approved'] },
  }, { session }).project({ courses: 1, hours: 1 }).toArray()
}

module.exports = { getApprovedMandatoryCourseIds, getExtraHoursApprovals }
