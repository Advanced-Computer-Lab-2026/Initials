const mongoose = require('mongoose');

// One row per student per evaluation. The unique index is what stops a student
// from being in two teams for the same evaluation, even if two leaders add them at once.
const evaluationMemberSchema = new mongoose.Schema({
event: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationEvent', required: true },
team: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationTeam', required: true },
student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

evaluationMemberSchema.index({ event: 1, student: 1 }, { unique: true });
evaluationMemberSchema.index({ student: 1 });

module.exports = mongoose.model('EvaluationMember', evaluationMemberSchema);