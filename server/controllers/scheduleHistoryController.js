const { listScheduleHistory, readPaging, readFilters, ScheduleHistoryError } = require('../services/scheduleHistory');

// GET /api/students/schedule-history?page=1&pageSize=25&action=reopened&from=2026-11-01&to=2026-11-05&q=sara
// The processing and reopening history of every advising student, newest first (req 123),
// optionally filtered by action type and date range (req 124) and searched by student ID or staff name or
// GUC email (req 125, ?q=). Every parameter is optional, and the ones given must all match.
// An unknown action type, a date that is not real, a from date after the to date, or search text that is
// too long answers 400 with a message.
// Read-only: coordinators and administrators may look, and nothing here changes an entry.
async function listHistory(req, res) {
  try {
    res.json(await listScheduleHistory({ ...readPaging(req.query), filters: readFilters(req.query) }));
  } catch (err) {
    if (err instanceof ScheduleHistoryError && err.code === 'INVALID_FILTER') {
      return res.status(400).json({ message: err.message });
    }
    console.error('Failed to load the schedule history:', err);
    res.status(500).json({ message: 'Failed to load the schedule history' });
  }
}

module.exports = { listHistory };
