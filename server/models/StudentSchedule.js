const mongoose = require('mongoose');

const courseAssignmentSchema = new mongoose.Schema(
  {
    courseOffering: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CourseOffering",
      required: true,
    },
    lectureSlots: [{ type: mongoose.Schema.Types.ObjectId, ref: "Slot" }],
    tutorialSlots: [{ type: mongoose.Schema.Types.ObjectId, ref: "Slot" }],
    labSlots: [{ type: mongoose.Schema.Types.ObjectId, ref: "Slot" }],
    creditHours: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const studentScheduleSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Term",
      required: true,
    },
    template: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScheduleTemplate",
      required: true,
    },
    studyGroup: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["Processed"],
      default: "Processed",
    },
    courses: [courseAssignmentSchema],
    totalCreditHours: { type: Number, required: true, min: 0 },
    processedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// One schedule per student per term.
studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

const StudentSchedule = mongoose.model(
  "StudentSchedule",
  studentScheduleSchema
);

module.exports = StudentSchedule;
