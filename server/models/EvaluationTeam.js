const mongoose = require('mongoose');

// A team registered for one evaluation. The leader is one of the members.
// `slot` is the booked slot, or null while the team has not booked yet.
// `staffCancellation` keeps the last booking the course staff cancelled (and why) until the team books again.
// `offeredSlots` are the replacement times the staff offered (every member was free then); the team may
// book one of them even after the registration deadline.
const staffCancellationSchema = new mongoose.Schema({
reason: { type: String, required: true },
start: Date,
end: Date,
room: String,
offeredSlots: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationSlot' }],
at: { type: Date, default: Date.now },
}, { _id: false });

const evaluationTeamSchema = new mongoose.Schema({
event: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationEvent', required: true, index: true },
leader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
slot: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationSlot', default: null },
staffCancellation: { type: staffCancellationSchema, default: null },
}, { timestamps: true });

module.exports = mongoose.model('EvaluationTeam', evaluationTeamSchema);