const mongoose = require('mongoose');
module.exports = mongoose.model('DeferredCharge', new mongoose.Schema({
  charge: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursCharge', required: true, unique: true },
  installment: { type: mongoose.Schema.Types.ObjectId, ref: 'UniversityInstallment', required: true },
  amountMinor: { type: Number, required: true, min: 1 },
  confirmedAt: { type: Date, required: true },
  status: { type: String, enum: ['outstanding', 'paid'], default: 'outstanding' },
}, { timestamps: true }));
