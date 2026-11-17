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
      required: function () { return this.status === 'Processed' && this.scheduleType !== 'Advising'; },
    },
    studyGroup: { type: String, required: function () { return this.status === 'Processed' && this.scheduleType !== 'Advising'; }, trim: true },
    scheduleType: { type: String, enum: ['Standard', 'Advising'], default: 'Standard' },
    readyAt: Date,
    requestRevision: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["Draft", "Ready for Student Review", "Processed"],
      default: "Processed",
    },
    courses: [courseAssignmentSchema],
    // Req. 60: the project is separate from the maximum four accompanying courses.
    bachelorProject: {
      season: { type: String, enum: ['Winter', 'Spring'] },
      outcome: { type: String, enum: ['pending', 'passed', 'failed'], default: 'pending' },
    },
    extraHours: {
      total: { type: Number, min: 0, default: 0 },
      approvalStatus: { type: String, enum: ['Not Required', 'Pending', 'Approved', 'Rejected'], default: 'Not Required' },
      paymentStatus: { type: String, enum: ['Not Required', 'Awaiting Approval', 'Pending', 'Paid', 'Deferred'], default: 'Not Required' },
    },
    totalCreditHours: { type: Number, required: true, min: 0 },
    processedAt: { type: Date, required: function () { return this.status === 'Processed'; } },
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
