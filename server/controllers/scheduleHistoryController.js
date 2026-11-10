const { listScheduleHistory, readPaging } = require('../services/scheduleHistory');

// GET /api/students/schedule-history?page=1&pageSize=25
// The processing and reopening history of every advising student, newest first (req 123).
// Read-only: coordinators and administrators may look, and nothing here changes an entry.
async function listHistory(req, res) {
  try {
    res.json(await listScheduleHistory(readPaging(req.query)));
  } catch (err) {
    console.error('Failed to load the schedule history:', err);
    res.status(500).json({ message: 'Failed to load the schedule history' });
  }
}

module.exports = { listHistory };
