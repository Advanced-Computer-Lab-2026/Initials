const mongoose = require('mongoose');
module.exports = mongoose.model('PaymentAttempt', new mongoose.Schema({
  charge: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursCharge', required: true, index: true },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'cancelled'], default: 'pending' },
  sessionId: { type: String, unique: true, sparse: true },
  checkoutUrl: String,
}, { timestamps: true }));
