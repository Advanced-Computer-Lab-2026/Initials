const mongoose = require('mongoose');
const { ALL_ACTIONS, isValidAction } = require('../services/workflowStatus');

// One document per completed step in a student's scheduling workflow.
const workflowActionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', default: null },
    action: { type: String, required: true, enum: ALL_ACTIONS },
    reason: { type: String, trim: true, maxlength: 2000, required: function () { return ['REOPENED', 'REVIEW_WITHDRAWN'].includes(this.action); } },
    slotChangeRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'SlotChangeRequest' },
    originalSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot' },
    replacementSlot: { type: mongoose.Schema.Types.ObjectId, ref: 'Slot' },
    responseNote: { type: String, trim: true, maxlength: 2000 },
    completedAt: { type: Date, required: true, default: Date.now },
    performedBy: {
      name: { type: String, trim: true },
      role: { type: String, trim: true },
    },
  },
  { timestamps: true }
);

workflowActionSchema.index({ student: 1, completedAt: -1 });

workflowActionSchema.pre('validate', async function () {
  const query = mongoose.model('Student').findById(this.student).select('studentType');
  const student = await (this.$session() ? query.session(this.$session()) : query).lean();
  if (!student) {
    throw new Error('Student not found');
  }
  if (!isValidAction(student.studentType, this.action)) {
    throw new Error(`${this.action} is not a valid action for ${student.studentType} students`);
  }
});

module.exports = mongoose.model('WorkflowAction', workflowActionSchema);
