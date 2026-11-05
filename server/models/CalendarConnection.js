const mongoose = require('mongoose');

// One connected third-party calendar per user (Req. 116).
// Only an OAuth refresh token is kept, encrypted. The calendar password is
// never requested or stored.
const calendarConnectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    provider: { type: String, enum: ['google'], default: 'google' },
    // Encrypted by services/googleCalendarService.js; excluded from queries by default.
    refreshToken: { type: String, required: true, select: false },
    // Ids of the events we created, so a re-sync updates them instead of duplicating.
    eventIds: { type: [String], default: [] },
    connectedAt: { type: Date, default: Date.now },
    lastSyncedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CalendarConnection', calendarConnectionSchema);