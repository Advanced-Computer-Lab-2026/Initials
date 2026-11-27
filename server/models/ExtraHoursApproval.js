const mongoose = require('mongoose');
const { Schema } = mongoose;
// Written only by the upstream approval workflow, never by student payment routes.
const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  // Links the advisor/coordinator request workflow to the payment workflow.
  sourceRequest: { type: Schema.Types.ObjectId, ref: 'ExtraHoursRequest', unique: true, sparse: true },
  graduationPlan: { type: Schema.Types.ObjectId, ref: 'GraduationPlan' },
  term: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  approvedAt: { type: Date, required: true },
  status: { type: String, enum: ['approved', 'revoked'], default: 'approved' },
  hours: { type: Number, required: true, min: 1 },
  courses: { type: [{ type: Schema.Types.ObjectId, ref: 'Course' }], validate: v => v.length > 0 },
  amountMinor: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  currency: { type: String, enum: ['EGP'], default: 'EGP' },
  activatedAt: Date,
}, { timestamps: true });
module.exports = mongoose.model('ExtraHoursApproval', schema);
