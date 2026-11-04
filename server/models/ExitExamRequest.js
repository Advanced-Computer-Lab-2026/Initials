const mongoose = require('mongoose');

const exitExamRequestSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected"],
      default: "Pending",
    },
    coordinatorResponse: {
      type: String,
      trim: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

exitExamRequestSchema.index(
  { student: 1, course: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "Pending" } }
);

const ExitExamRequest = mongoose.model("ExitExamRequest", exitExamRequestSchema);

module.exports = ExitExamRequest;