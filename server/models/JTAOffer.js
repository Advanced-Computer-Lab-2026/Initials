const { Schema, model } = require('mongoose');

const slotRef = { type: Schema.Types.ObjectId, ref: 'Slot', required: true };

const applicationSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  selectedLabSlotIds: [slotRef],
  acceptedLabSlotIds: [slotRef],
  status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
}, { timestamps: true });

const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: String,
  message: String,
});

const offerSchema = new Schema({
  courseOffering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  labs: [{
    _id: false,
    slot: slotRef,
    vacancies: { type: Number, min: 1, validate: Number.isSafeInteger, default: undefined },
  }],
  deadline: Date,
  applications: [applicationSchema],
  pendingNotifications: [notificationSchema],
}, { timestamps: true, optimisticConcurrency: true });

offerSchema.index({ courseOffering: 1, createdAt: -1 });
offerSchema.index({ 'applications.student': 1 });

module.exports = model('JTAOffer', offerSchema);
