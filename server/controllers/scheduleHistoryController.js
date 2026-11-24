const { listScheduleHistory, readPaging, readFilters, ScheduleHistoryError } = require('../services/scheduleHistory');
const { exportScheduleHistory, buildScheduleHistoryCsv, exportFileName, EXPORT_ROW_CAP } = require('../services/scheduleHistoryExport');

// A refused search or filter is the caller's mistake: 400 with a message fit to show. Anything else is ours.
function answerFilterError(err, res) {
  if (err instanceof ScheduleHistoryError && err.code === 'INVALID_FILTER') {
    res.status(400).json({ message: err.message });
    return true;
  }
  return false;
}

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
    if (answerFilterError(err, res)) return;
    console.error('Failed to load the schedule history:', err);
    res.status(500).json({ message: 'Failed to load the schedule history' });
  }
}

// GET /api/students/schedule-history/export?action=reopened&from=2026-11-01&to=2026-11-05&q=sara   (req 126)
// The same entries as the list for the same search and filters, but ALL of them rather than one page, as a
// CSV file download. At most 10,000 entries (the newest); X-Export-Truncated says whether there were more.
// The same 400 answers as the list for a refused search or filter. Read-only, for the same roles as the list.
async function exportHistory(req, res) {
  try {
    const { entries, total, truncated } = await exportScheduleHistory({ filters: readFilters(req.query) });
    // The browser page reads these to tell the person how many entries were exported and whether the cap was hit.
    res.set('Access-Control-Expose-Headers', 'Content-Disposition, X-Export-Row-Count, X-Export-Total, X-Export-Truncated, X-Export-Cap');
    res.set({
      'Cache-Control': 'no-store',
      'X-Export-Row-Count': String(entries.length),
      'X-Export-Total': String(total),
      'X-Export-Truncated': String(truncated),
      'X-Export-Cap': String(EXPORT_ROW_CAP),
    });
    res.attachment(exportFileName()); // sets Content-Disposition, and Content-Type text/csv
    res.send(buildScheduleHistoryCsv(entries));
  } catch (err) {
    if (answerFilterError(err, res)) return;
    console.error('Failed to export the schedule history:', err);
    res.status(500).json({ message: 'Failed to export the schedule history' });
  }
}

module.exports = { listHistory, exportHistory };
