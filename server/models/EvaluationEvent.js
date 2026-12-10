const mongoose = require('mongoose');

// One evaluation that course staff open for a course offering, e.g. "Milestone 2 evaluation".
// The bookable slots are generated from `windows` and `rooms` and stored in EvaluationSlot.
const windowSchema = new mongoose.Schema({
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },      // Cairo date, "2026-12-13"
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ }, // "10:00"
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },   // "13:00"
}, { _id: false });

const evaluationEventSchema = new mongoose.Schema({
courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true, index: true },
project: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseProject' },
term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
title: { type: String, required: true, trim: true },
slotMinutes: { type: Number, required: true, min: 5, max: 240 },
minTeamSize: { type: Number, required: true, min: 1 },
maxTeamSize: { type: Number, required: true, min: 1 },
rooms: { type: [String], required: true },
windows: { type: [windowSchema], required: true },
registrationDeadline: { type: Date, required: true },
status: { type: String, enum: ['Open', 'Closed'], default: 'Open' },
// Set when the automatic "book before tomorrow's deadline" reminder went out, so it is sent only once.
unbookedReminderSentAt: { type: Date, default: null },
}, { timestamps: true });

evaluationEventSchema.index({ project: 1, createdBy: 1 }, {
  unique: true, partialFilterExpression: { project: { $type: 'objectId' } },
});

module.exports = mongoose.model('EvaluationEvent', evaluationEventSchema);
