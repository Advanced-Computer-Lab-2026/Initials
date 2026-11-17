const mongoose = require('mongoose')
const SlotChangeRequest = require('../models/SlotChangeRequest')

async function loadDependencies(student, termId, { session } = {}) {
  const ids = value => [new mongoose.Types.ObjectId(String(value)), String(value)]
  const scope = { student: { $in: ids(student._id) }, term: { $in: ids(termId) }, status: { $in: ['Pending', 'pending'] } }
  const pending = name => mongoose.connection.collection(name).find(scope, { session }).project({ _id: 1 }).toArray()
  const query = SlotChangeRequest.find(scope)
  const reads = [
    () => (session ? query.session(session) : query).lean(),
    () => pending('extrahoursapprovals'),
    // Legacy removal decisions have no term, matching the existing removal-approval reader.
    () => mongoose.connection.collection('mandatoryremovalrequests').find({ student: scope.student, status: scope.status, $or: [{ term: scope.term }, { term: null }] }, { session }).project({ _id: 1 }).toArray(),
  ]
  const values = []
  if (session) { for (const read of reads) values.push(await read()) }
  else values.push(...await Promise.all(reads.map(read => read())))
  const [slotRequests, extraApprovals, removalApprovals] = values
  return { pendingSlotRequests: slotRequests.length, pendingApprovals: extraApprovals.length + removalApprovals.length }
}

module.exports = { loadDependencies }
