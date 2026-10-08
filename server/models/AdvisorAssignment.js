const mongoose = require('mongoose');

// History of who advised whom. Student.advisor holds the current advisor;
// these rows are only read to show history. Write them through
// services/advisorAssignment.js so the two never disagree.
const advisorAssignmentSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },

    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // null when the advisor was set before history was recorded.
    assignedAt: {
      type: Date,
      default: Date.now,
    },

    // null while this is the student's current advisor.
    unassignedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

advisorAssignmentSchema.index({ advisor: 1, assignedAt: -1 });
// A student has at most one open assignment.
advisorAssignmentSchema.index(
  { student: 1 },
  { unique: true, partialFilterExpression: { unassignedAt: null } }
);

module.exports = mongoose.model(
  'AdvisorAssignment',
  advisorAssignmentSchema
);
