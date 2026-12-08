const mongoose = require('mongoose');

// One bookable time in one room. `team` is null while the slot is free.
// Booking sets it with a single conditional update, so two teams can never get the same slot.
// `closedReason` is set when the course staff cancel a booking here; a closed slot can't be booked again.
const evaluationSlotSchema = new mongoose.Schema({
event: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationEvent', required: true },
start: { type: Date, required: true },
end: { type: Date, required: true },
room: { type: String, required: true, trim: true },
team: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationTeam', default: null },
closedReason: { type: String, default: null },
}, { timestamps: true });

evaluationSlotSchema.index({ event: 1, start: 1 });
// The same room cannot have two slots starting at the same moment.
evaluationSlotSchema.index({ room: 1, start: 1 }, { unique: true });

module.exports = mongoose.model('EvaluationSlot', evaluationSlotSchema);