const mongoose = require('mongoose');
module.exports = mongoose.model('UniversityInstallment', new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  label: { type: String, required: true },
  dueAt: { type: Date, required: true },
  status: { type: String, enum: ['outstanding', 'paid'], default: 'outstanding' },
}, { timestamps: true }));
