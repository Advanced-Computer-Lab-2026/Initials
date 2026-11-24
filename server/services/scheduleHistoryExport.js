// Exporting the schedule history as a CSV file (req 126).
// Read-only. It asks for the entries with exactly the same search and filters as the list on the page
// (matchingStages in scheduleHistory.js), so the file holds what the page shows, newest first, on every page.
const WorkflowAction = require('../models/WorkflowAction');
const { matchingStages, ROW_FIELDS, toHistoryEntry } = require('./scheduleHistory');
const { toCsv } = require('../utils/csv');

// The most entries one export holds. When more match, the newest are exported and the caller is told.
const EXPORT_ROW_CAP = 10000;

// The same columns as the table on the page, with the student name and the staff email and role as columns of their own.
const COLUMNS = [
  'Student ID',
  'Student name',
  'Action',
  'Schedule version',
  'Staff full name',
  'Staff GUC email',
  'Staff role',
  'Date and time (Cairo)',
  'Reopening reason',
];

const stampParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function cairoParts(date) {
  return Object.fromEntries(stampParts.formatToParts(date).map(({ type, value }) => [type, value]));
}

// A moment as 2026-11-05 14:30:00 in Cairo time, a form Excel reads as a date and time.
function formatCairoDateTime(date) {
  if (!date) return '';
  const p = cairoParts(new Date(date));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// A day as 2026-11-10 in Cairo time, for the file name.
function cairoDateStamp(date = new Date()) {
  const p = cairoParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

function exportFileName(date = new Date()) {
  return `schedule-history-${cairoDateStamp(date)}.csv`;
}

// The text of the CSV file for a list of entries (as the API returns them), starting with the BOM.
function buildScheduleHistoryCsv(entries) {
  const rows = entries.map((entry) => [
    entry.student.studentId,
    entry.student.fullName,
    entry.actionLabel,
    entry.scheduleVersion,
    entry.staff?.fullName,
    entry.staff?.email,
    entry.staff?.role,
    formatCairoDateTime(entry.completedAt),
    entry.reopeningReason,
  ]);
  return toCsv([COLUMNS, ...rows]);
}

// Every entry matching the search and filters (from readFilters), newest first, up to the cap.
// Resolves to { entries, total, truncated }: 'total' is how many entries match, and 'truncated' is true when
// that is more than the cap, so the file holds only the newest ones.
async function exportScheduleHistory({ filters = {}, limit = EXPORT_ROW_CAP } = {}) {
  const [result] = await WorkflowAction.aggregate([
    ...matchingStages({ filters }),
    {
      $facet: {
        rows: [{ $limit: limit }, { $project: ROW_FIELDS }],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  const total = result?.total?.[0]?.count ?? 0;
  return { entries: (result?.rows ?? []).map(toHistoryEntry), total, truncated: total > limit };
}

module.exports = { EXPORT_ROW_CAP, COLUMNS, formatCairoDateTime, cairoDateStamp, exportFileName, buildScheduleHistoryCsv, exportScheduleHistory };
