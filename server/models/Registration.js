const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
  status: { type: String, enum: ['current', 'completed', 'cancelled'], default: 'current' },
  // Extra-hours reversals remove only registrations that settlement inserted.
  sourceExtraHoursApproval: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursApproval', index: true },
}, { timestamps: true });

registrationSchema.index({ student: 1, course: 1, term: 1 }, { unique: true });
module.exports = mongoose.model('Registration', registrationSchema);
