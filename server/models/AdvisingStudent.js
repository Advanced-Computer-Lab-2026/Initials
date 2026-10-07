const mongoose = require('mongoose')

const advisorSchema = new mongoose.Schema(
  {
    fullName: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
  },
  { _id: false },
)

const advisingStudentSchema = new mongoose.Schema(
  {
    studentId: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{2}-\d{5}$/,
      unique: true,
    },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    major: { type: String, trim: true, default: '' },
    advisingReason: { type: String, trim: true, default: '' },
    scheduleStatus: { type: String, trim: true, default: '' },
    pendingRequestType: { type: String, trim: true, default: '' },
    assignedAdvisor: { type: advisorSchema, default: null },
    workflowStatus: {
      type: String,
      enum: [
        'Not Started',
        'Draft',
        'Ready for Student Review',
        'Change Request Pending',
        'Pending Approval',
        'Awaiting Payment Choice',
        'Deferred to Next Installment',
        'Ready to Process',
        'Processed',
        'Reopened',
      ],
      default: 'Not Started',
    },
    blockingStep: { type: String, trim: true, default: '' },
    workflowUpdatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
)

module.exports = mongoose.model('AdvisingStudent', advisingStudentSchema)
