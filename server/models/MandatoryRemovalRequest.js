const mongoose = require('mongoose');

// Req 64: an Advisor asks to remove a mandatory course from an advising student.
const CASE_TYPES = ['first-makeup', 'second-makeup', 'over-157-hours', 'restricted-pair'];

const mandatoryRemovalRequestSchema = new mongoose.Schema(
{
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    caseType: { type: String, enum: CASE_TYPES, required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    // Req 69: the Coordinator's decision.
    responseNote: { type: String, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
},
{ timestamps: true }
);

module.exports = mongoose.model('MandatoryRemovalRequest', mandatoryRemovalRequestSchema);
module.exports.CASE_TYPES = CASE_TYPES;