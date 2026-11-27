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
    activatedAt: { $ne: null },
  }, { session }).project({ courses: 1, hours: 1, activatedAt: 1 }).toArray()
}

async function getUnsettledExtraHoursRequests(student, termId, { session } = {}) {
  return mongoose.connection.collection('extrahoursrequests').find({
    student: { $in: [student._id, String(student._id)] },
    term: { $in: [new mongoose.Types.ObjectId(String(termId)), String(termId)] },
    decision: 'Approved', settlementStatus: { $in: ['AwaitingPaymentChoice', 'Failed'] },
  }, { session }).project({ courses: 1, totalHours: 1, settlementOption: 1, settlementStatus: 1 }).toArray()
}

function settlementMessage(request) {
  if (request.settlementStatus === 'Failed') return 'Student payment failed. Waiting for payment or confirmed deferral.'
  if (request.settlementOption === 'PayNow') return 'Extra hours approved. Waiting for the student to complete payment.'
  if (request.settlementOption === 'Defer') return 'Extra hours approved. Waiting for the student to confirm deferral.'
  return 'Extra hours approved. Waiting for the student to choose payment or deferral.'
}

function courseSettlementMessage(selection, courseId) {
  const request = (selection.unsettledExtraHours || []).find(request => request.courses.some(row => String(row.course) === String(courseId)))
  return request ? settlementMessage(request) : ''
}

module.exports = { getApprovedMandatoryCourseIds, getExtraHoursApprovals, getUnsettledExtraHoursRequests, settlementMessage, courseSettlementMessage }
