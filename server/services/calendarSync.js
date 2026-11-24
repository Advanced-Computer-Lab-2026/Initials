// Req. 116: copies a student's processed weekly schedule into their connected Google Calendar.

const { buildEvents, loadSyncableSchedule } = require('./scheduleToCalendarEvents');

// An expected problem with a message the student can read, and the HTTP status to answer with.
class SyncError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const NOTHING_TO_SYNC = {
  'no-term': new SyncError(409, 'There is no current term to sync.'),
  'no-student': new SyncError(404, 'Student not found.'),
  'not-processed': new SyncError(409, 'Your schedule is not processed yet, so it cannot be added to your calendar.'),
  'no-schedule': new SyncError(404, 'No schedule was found for the current term.'),
};

// Syncing again replaces what the last sync created, so nothing is duplicated.
async function syncStudentCalendar(userId, { now = new Date(), overrides = {} } = {}) {
  const d = { ...overrides };
  d.CalendarConnection ||= require('../models/CalendarConnection');
  d.google ||= require('./googleCalendarService');
  d.loadSchedule ||= loadSyncableSchedule;

  const connection = await d.CalendarConnection.findOne({ user: userId }).select('+refreshToken');
  if (!connection) throw new SyncError(404, 'Connect your Google Calendar first.');

  const loaded = await d.loadSchedule(userId, { now });
  if (loaded.error) {
    const known = NOTHING_TO_SYNC[loaded.error];
    throw new SyncError(known.status, known.message);
  }
  const { term, sessions } = loaded;
  if (!term.teachingStart || !term.teachingEnd) throw new SyncError(409, 'The current term has no teaching dates yet.');

  const events = buildEvents(sessions, term);
  if (!events.length) throw new SyncError(409, 'Your schedule has no sessions to add.');

  const refreshToken = d.google.decryptToken(connection.refreshToken);

  // Create the new events first and delete the old ones only afterwards, so a failure
  // part-way never leaves the student with an empty calendar.
  let created;
  try {
    created = await d.google.createEvents(refreshToken, events);
  } catch (error) {
    if (d.google.isAccessRevoked(error)) {
      await d.CalendarConnection.deleteOne({ _id: connection._id });
      throw new SyncError(409, 'Calendar access was revoked. Please connect again.');
    }
    throw error;
  }
  // Remove the previous sync: first by the ids we saved, then by our private marker, which
  // also catches events whose ids were lost. The events just created are always kept.
  await d.google.deleteEvents(refreshToken, connection.eventIds || []);
  await d.google.deleteTaggedEvents(refreshToken, created);

  const lastSyncedAt = now;
  await d.CalendarConnection.updateOne({ _id: connection._id }, { eventIds: created, lastSyncedAt });
  return { created: created.length, term: `${term.season} ${term.academicYear}`, lastSyncedAt };
}

module.exports = { SyncError, syncStudentCalendar };