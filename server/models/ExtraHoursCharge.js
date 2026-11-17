const mongoose = require('mongoose');
module.exports = mongoose.model('ExtraHoursCharge', new mongoose.Schema({
  approval: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursApproval', required: true, unique: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  amountMinor: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  currency: { type: String, enum: ['EGP'], default: 'EGP' },
  status: { type: String, enum: ['unpaid', 'pending', 'paid', 'deferred', 'refunded', 'cancelled'], default: 'unpaid' },
  method: { type: String, enum: ['wallet', 'gateway', 'installment'] },
  activeAttempt: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentAttempt' },
  reference: String,
  settledAt: Date,
  reversal: {
    kind: { type: String, enum: ['refund', 'deferred-cancellation'] },
    reason: { type: String, trim: true, maxlength: 500 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: Date,
    reference: String,
    deferredCharge: { type: mongoose.Schema.Types.ObjectId, ref: 'DeferredCharge' },
  },
}, { timestamps: true }));
