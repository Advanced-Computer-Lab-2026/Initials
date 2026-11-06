const mongoose = require('mongoose');

const graduationPlanSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['Draft', 'Submitted', 'Accepted', 'Rejected'],
      default: 'Draft',
    },
    // An array of terms and the courses assigned to them
    terms: [
      {
        term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
        courses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }]
      }
    ],
    responseNote: {
      type: String,
      trim: true,
    },
    submittedAt: {
      type: Date,
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('GraduationPlan', graduationPlanSchema);