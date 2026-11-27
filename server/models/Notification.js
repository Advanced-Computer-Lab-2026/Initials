const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
    },
    link: {
      type: String,
    },
    planHours: {
      plan: { type: mongoose.Schema.Types.ObjectId, ref: 'GraduationPlan' },
      review: mongoose.Schema.Types.ObjectId,
    },
            isRead: {
      type: Boolean,
      default: false,
    },
    // Optional. Same recipient + same key = created once (reminders, probation warning).
    dedupeKey: {
      type: String,
    },
    emailSentAt: Date,
    emailClaimedAt: Date,
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Notification', notificationSchema);
