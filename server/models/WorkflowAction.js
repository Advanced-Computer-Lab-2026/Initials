const mongoose = require('mongoose');
const { ALL_ACTIONS, isValidAction } = require('../services/workflowStatus');

// One document per completed step in a student's scheduling workflow.
//
// PROCESSED and REOPENED entries are also the schedule history shown to coordinators and
// administrators (req 123). Write those only through recordScheduleAction in
// services/scheduleHistory.js, which fills in the three fields below that only they use.
const workflowActionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    action: { type: String, required: true, enum: ALL_ACTIONS },
    completedAt: { type: Date, required: true, default: Date.now },
    // A copy of the staff member's details at the time, so the history stays correct
    // if they later change role or are removed.
    performedBy: {
      name: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      role: { type: String, trim: true },
    },
    // PROCESSED and REOPENED only: version N is the Nth time the student's schedule was processed.
    // A REOPENED entry carries the version it reopens.
    scheduleVersion: { type: Number, min: 1, validate: { validator: Number.isInteger, message: 'scheduleVersion must be a whole number' } },
    // REOPENED only.
    reopeningReason: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

workflowActionSchema.index({ student: 1, completedAt: -1 });
// Serves the schedule history list, newest first.
workflowActionSchema.index({ action: 1, completedAt: -1 });
// A schedule version can be processed once and reopened once. This also stops two staff members
// recording the same version at the same moment. Entries without a version are not covered.
workflowActionSchema.index(
  { student: 1, action: 1, scheduleVersion: 1 },
  { unique: true, partialFilterExpression: { scheduleVersion: { $exists: true } } }
);

workflowActionSchema.pre('validate', async function () {
  const student = await mongoose.model('Student').findById(this.student).select('studentType').lean();
  if (!student) {
    throw new Error('Student not found');
  }
  if (!isValidAction(student.studentType, this.action)) {
    throw new Error(`${this.action} is not a valid action for ${student.studentType} students`);
  }
  if (this.reopeningReason && this.action !== 'REOPENED') {
    this.invalidate('reopeningReason', 'Only a REOPENED entry has a reopening reason');
  }
});

module.exports = mongoose.model('WorkflowAction', workflowActionSchema);
