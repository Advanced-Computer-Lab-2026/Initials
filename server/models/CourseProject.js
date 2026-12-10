const mongoose = require('mongoose');

const { Schema } = mongoose;
const studentRef = { type: Schema.Types.ObjectId, ref: 'Student', required: true };
const userRef = { type: Schema.Types.ObjectId, ref: 'User' };

const applicationSchema = new Schema({
  applicant: studentRef,
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'closed', 'withdrawn'],
    default: 'pending',
  },
}, { timestamps: true });

const teamSchema = new Schema({
  owner: { ...studentRef, required: false },
  members: [studentRef],
  randomlyAssignedMembers: [studentRef],
  evaluator: userRef,
  evaluationBooking: {
    type: new Schema({
      slot: { type: Schema.Types.ObjectId, ref: 'EvaluationSlot', required: true },
      attendees: [studentRef],
      bookedBy: userRef,
      automatic: Boolean,
      conflicts: [{ student: studentRef, type: { type: String } }],
    }, { _id: false }),
    default: undefined,
  },
  evaluationIssue: String,
  recruiting: { type: Boolean, default: true },
  applications: [applicationSchema],
});

const notificationSchema = new Schema({
  recipient: studentRef,
  title: String,
  message: String,
  link: String,
  dedupeKey: String,
});

const courseProjectSchema = new Schema({
  courseOffering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  teamSize: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  formationDeadline: { type: Date, required: true },
  finalizedAt: { type: Date, default: null },
  evaluationStart: Date,
  evaluationEnd: Date,
  evaluatorsAssignedAt: Date,
  evaluatorReminderAt: Date,
  bookingAnnouncedAt: Date,
  noEvaluatorNoticeAt: Date,
  evaluationsAssignedAt: Date,
  teams: [teamSchema],
  pendingNotifications: [notificationSchema],
}, { timestamps: true, optimisticConcurrency: true });

courseProjectSchema.index({ courseOffering: 1 }, { unique: true, name: 'one_project_per_course_offering' });
courseProjectSchema.index({ finalizedAt: 1, formationDeadline: 1 });

module.exports = mongoose.model('CourseProject', courseProjectSchema);
