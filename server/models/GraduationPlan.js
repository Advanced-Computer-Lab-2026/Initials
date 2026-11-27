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
    },
    hoursReviews: [{
      term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
      courses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
      standardHours: { type: Number, required: true },
      totalHours: { type: Number, required: true },
      hours: { type: Number, required: true, min: 1 },
      status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
      sentAt: { type: Date, default: Date.now },
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decidedAt: Date,
    }],
    exitExam: {
      request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExitExamRequest' },
      course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GraduationPlan', graduationPlanSchema);
