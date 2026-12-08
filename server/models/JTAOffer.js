const { Schema, model } = require('mongoose');

const slotRef = { type: Schema.Types.ObjectId, ref: 'Slot', required: true };
const previousExperienceSchema = new Schema({
  course: { type: String, required: true, trim: true, maxlength: 120 },
  supervisor: { type: String, required: true, trim: true, maxlength: 120 },
}, { _id: false });

const applicationSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  selectedLabSlotIds: [slotRef],
  acceptedLabSlotIds: [slotRef],
  rejectedLabSlotIds: [slotRef],
  previousExperience: previousExperienceSchema,
  status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
}, { timestamps: true });

const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: String,
  message: String,
  link: String,
});

const offerSchema = new Schema({
  courseOffering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  labs: [{
    _id: false,
    slot: slotRef,
    vacancies: { type: Number, enum: [1, 2], default: 2 },
    filledAcrossOffers: Boolean,
  }],
  deadline: { type: Date, required: true },
  reviewDeadline: { type: Date, required: true },
  reviewFinalizedAt: { type: Date, default: null },
  applications: [applicationSchema],
  pendingNotifications: [notificationSchema],
}, { timestamps: true, optimisticConcurrency: true });

offerSchema.index({ courseOffering: 1 }, { unique: true, name: 'one_jta_offer_per_course_offering' });
offerSchema.index({ reviewFinalizedAt: 1, reviewDeadline: 1 });
offerSchema.index({ 'applications.student': 1 });

module.exports = model('JTAOffer', offerSchema);
