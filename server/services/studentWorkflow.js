const WorkflowAction = require('../models/WorkflowAction');

// Latest completed action per student, keyed by student id.
// Pass studentIds to limit the lookup to those students.
async function getLatestActions(studentIds, termId) {
  const pipeline = [];
  if (studentIds) {
    pipeline.push({ $match: { student: { $in: studentIds } } });
  }
  // Legacy actions have no term. New draft actions must not lock another term's draft.
  if (termId) {
    const mongoose = require('mongoose');
    pipeline.push({ $match: { $or: [{ term: new mongoose.Types.ObjectId(String(termId)) }, { term: null }] } });
  }
  pipeline.push(
    { $sort: { completedAt: -1, _id: -1 } },
    {
      $group: {
        _id: '$student',
        action: { $first: '$action' },
        completedAt: { $first: '$completedAt' },
      },
    }
  );

  const latestActions = await WorkflowAction.aggregate(pipeline);
  return new Map(latestActions.map((a) => [String(a._id), a]));
}

module.exports = { getLatestActions };
