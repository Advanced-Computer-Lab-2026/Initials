// The schedule history (req 123): who processed or reopened an advising student's schedule, and when.
//
// Entries live in WorkflowAction, the same collection that drives each student's workflow status,
// so recording one also moves the student's status to Processed or Reopened.
// Entries are never edited or deleted; nothing in this file updates or removes one.
const mongoose = require('mongoose');
const Student = require('../models/Student');
const User = require('../models/User');
const WorkflowAction = require('../models/WorkflowAction');
const { isAdvisor } = require('../utils/roles');
const { getWorkflowState } = require('./workflowStatus');

const SCHEDULE_ACTIONS = ['PROCESSED', 'REOPENED'];
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const SEARCH_MAX_LENGTH = 100;

class ScheduleHistoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ScheduleHistoryError';
    this.code = code;
  }
}

// ---------- Recording ----------

// What the history keeps about the staff member: a Coordinator, or a teaching assistant who is
// in the advising system (an Advisor). Accepts a User document or any object with the same fields.
function staffSnapshot(staff) {
  const role = staff?.role === 'coordinator' ? 'Coordinator' : isAdvisor(staff) ? 'Advisor' : null;
  if (!role || !staff.fullName || !staff.email) {
    throw new ScheduleHistoryError('INVALID_STAFF', 'Only an Advisor or a Coordinator can process or reopen a schedule.');
  }
  return { name: staff.fullName, email: staff.email, role };
}

// Records that a staff member processed or reopened an advising student's schedule.
// Requirements 81 (process) and 82 (reopen) call this once, after their own checks succeed.
//
//   await recordScheduleAction({ studentId: student._id, action: 'PROCESSED', staff: req.user });
//   await recordScheduleAction({ studentId: student._id, action: 'REOPENED', staff: req.user, reason: 'Wrong lab group' });
//
//   studentId   _id of an Advising student.
//   action      'PROCESSED' or 'REOPENED'.
//   staff       the signed-in user (req.user). Must be a Coordinator, or an Advisor.
//   reason      REOPENED only, and required: why the schedule was reopened (up to 500 characters).
//   completedAt optional, defaults to now. Seeds and tests use it to back-date entries.
//
// The schedule version is worked out here, so callers never pass it. Version N is the Nth
// processing. A reopen is logged against the version it reopens. Calls must alternate: a schedule
// can only be reopened right after it was processed, and processed again only after a reopen.
//
// Resolves to the saved entry. Rejects with a ScheduleHistoryError whose `code` is one of
// INVALID_ACTION, INVALID_STAFF, STUDENT_NOT_FOUND, NOT_ADVISING_STUDENT, REASON_REQUIRED,
// ALREADY_PROCESSED, NOT_PROCESSED or CONFLICT, so the caller can turn it into an HTTP answer.
async function recordScheduleAction({ studentId, action, staff, reason, completedAt, term, session }) {
  if (!SCHEDULE_ACTIONS.includes(action)) {
    throw new ScheduleHistoryError('INVALID_ACTION', `Action must be one of: ${SCHEDULE_ACTIONS.join(', ')}.`);
  }
  const performedBy = staffSnapshot(staff);

  const scoped = query => session ? query.session(session) : query;
  const student = await scoped(Student.findById(studentId).select('studentType')).lean();
  if (!student) throw new ScheduleHistoryError('STUDENT_NOT_FOUND', 'Student not found.');
  if (student.studentType !== 'Advising') {
    throw new ScheduleHistoryError('NOT_ADVISING_STUDENT', 'Only advising students have a schedule history.');
  }

  const reopeningReason = action === 'REOPENED' && typeof reason === 'string' ? reason.trim() : '';
  if (action === 'REOPENED' && !reopeningReason) {
    throw new ScheduleHistoryError('REASON_REQUIRED', 'A reason is required to reopen a schedule.');
  }

  const latest = await scoped(WorkflowAction.findOne({ student: student._id, ...(term && { term }), action: { $in: SCHEDULE_ACTIONS } }).sort({ completedAt: -1, _id: -1 })).lean();
  const processedCount = await scoped(WorkflowAction.countDocuments({ student: student._id, action: 'PROCESSED' }));

  let scheduleVersion;
  if (action === 'PROCESSED') {
    if (latest?.action === 'PROCESSED') {
      throw new ScheduleHistoryError('ALREADY_PROCESSED', 'This schedule is already processed. Reopen it first.');
    }
    scheduleVersion = processedCount + 1;
  } else {
    if (latest?.action !== 'PROCESSED' && !(session && term && !latest)) {
      throw new ScheduleHistoryError('NOT_PROCESSED', 'Only a processed schedule can be reopened.');
    }
    if (latest?.scheduleVersion) scheduleVersion = latest.scheduleVersion;
    else if (latest && term) scheduleVersion = await scoped(WorkflowAction.countDocuments({ student: student._id, action: 'PROCESSED', completedAt: { $lte: latest.completedAt } }));
    else if (latest) scheduleVersion = processedCount;
  }

  try {
    const data = {
      ...(term && { term }),
      student: student._id,
      action,
      completedAt: completedAt ?? new Date(),
      performedBy,
      scheduleVersion,
      ...(action === 'REOPENED' ? { reopeningReason, reason: reopeningReason } : {}),
    };
    const entry = session ? (await WorkflowAction.create([data], { session }))[0] : await WorkflowAction.create(data);
    return entry.toObject();
  } catch (error) {
    // The unique index caught two staff members recording the same version at once.
    if (error?.code === 11000) {
      throw new ScheduleHistoryError('CONFLICT', 'This schedule was just updated by someone else. Reload and try again.');
    }
    throw error;
  }
}

// ---------- Listing ----------

// Reads ?page and ?pageSize. Anything missing or invalid falls back to a safe value.
function readPaging(query = {}) {
  const page = Number.parseInt(query.page, 10);
  const pageSize = Number.parseInt(query.pageSize, 10);
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    pageSize: Number.isInteger(pageSize) && pageSize >= 1 ? Math.min(pageSize, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE,
  };
}

// ---------- Search and filters (reqs 124 and 125) ----------

// The history's days are Cairo days, so "5 November" means 5 November in Africa/Cairo, whatever the server's own clock says.
const HISTORY_TIME_ZONE = 'Africa/Cairo';
const zoneParts = new Intl.DateTimeFormat('en-US', {
  timeZone: HISTORY_TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});

// How far Cairo's clock is ahead of UTC at a given moment, in milliseconds (Egypt uses summer time).
function cairoOffsetMs(instantMs) {
  const parts = Object.fromEntries(zoneParts.formatToParts(new Date(instantMs)).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(instantMs / 1000) * 1000;
}

// The first moment of a calendar day in Cairo. A day number past the end of the month rolls into the next month.
// The second look at the offset keeps days on which the clocks change correct.
function startOfCairoDay(year, month, day) {
  const guess = Date.UTC(year, month - 1, day);
  const firstTry = guess - cairoOffsetMs(guess);
  return new Date(guess - cairoOffsetMs(firstTry));
}

function filterError(message) {
  return new ScheduleHistoryError('INVALID_FILTER', message);
}

function readOne(value, name) {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw filterError(`Give only one ${name}.`);
  return value.trim();
}

// Reads a date like 2026-11-05 and checks it is a real calendar day.
function readDay(text, name) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const [year, month, day] = match ? match.slice(1).map(Number) : [];
  const real = match && new Date(Date.UTC(year, month - 1, day));
  if (!match || real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) {
    throw filterError(`The ${name} date must be a real date written like 2026-11-05.`);
  }
  return { year, month, day };
}

// Reads ?action, ?from, ?to and ?q. Leaving one out, or leaving it empty, means no filter on it.
//   action  Processed or Reopened (any letter case); "all" also means no filter.
//   from    first day to include, as 2026-11-05.
//   to      last day to include. Both end days count in full, in Cairo time, so from=to is one whole day.
//   q       search text (req 125): part of a student ID, or of the staff member's name or GUC email.
// Throws a ScheduleHistoryError with code INVALID_FILTER and a message fit to show the user for an unknown
// action type, a date that is not real, a from date after the to date, or search text that is too long.
// Returns { action, from, until, fromText, toText, search }: 'until' is the first moment AFTER the last day, so the
// last day is included right up to its final millisecond.
function readFilters(query = {}) {
  const actionText = readOne(query.action, 'action type');
  const fromText = readOne(query.from, 'from date');
  const toText = readOne(query.to, 'to date');
  const search = readOne(query.q, 'search text');
  if (search.length > SEARCH_MAX_LENGTH) {
    throw filterError(`The search text is too long. Use at most ${SEARCH_MAX_LENGTH} characters.`);
  }

  let action;
  if (actionText && actionText.toLowerCase() !== 'all') {
    action = actionText.toUpperCase();
    if (!SCHEDULE_ACTIONS.includes(action)) {
      throw filterError(`Unknown action type "${actionText.slice(0, 40)}". Choose Processed or Reopened.`);
    }
  }

  const from = fromText ? readDay(fromText, 'from') : null;
  const to = toText ? readDay(toText, 'to') : null;
  if (from && to && Date.UTC(from.year, from.month - 1, from.day) > Date.UTC(to.year, to.month - 1, to.day)) {
    throw filterError('The from date must be on or before the to date.');
  }

  return {
    action,
    from: from ? startOfCairoDay(from.year, from.month, from.day) : undefined,
    until: to ? startOfCairoDay(to.year, to.month, to.day + 1) : undefined,
    fromText: fromText || undefined,
    toText: toText || undefined,
    search: search || undefined,
  };
}

// Makes text safe to use inside a regular expression: every special character is matched as itself.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The $match stage that applies the search and the filters. Each one is an entry in 'conditions', and all of them
// must hold, so a search narrows an action type or a date range, and the other way round.
function filterStages({ action, from, until, search } = {}) {
  const conditions = [];
  if (action) conditions.push({ action });
  if (from) conditions.push({ completedAt: { $gte: from } });
  if (until) conditions.push({ completedAt: { $lt: until } });
  if (search) {
    // Req 125: part of the student ID, or of the staff member's name or GUC email. Upper or lower case, and the
    // text is matched literally (escaped), never as a pattern, so characters like ( . * + mean themselves.
    const contains = { $regex: escapeRegex(search), $options: 'i' };
    conditions.push({ $or: [{ 'studentDoc.studentId': contains }, { 'performedBy.name': contains }, { 'performedBy.email': contains }] });
  }
  return conditions.length > 0 ? [{ $match: { $and: conditions } }] : [];
}

// One history entry as the API returns it.
function toHistoryEntry(row) {
  return {
    id: row._id,
    student: {
      id: row.student,
      studentId: row.studentDoc?.studentId ?? null,
      fullName: row.studentDoc?.fullName ?? null,
    },
    action: row.action,
    actionLabel: getWorkflowState('Advising', row.action).status,
    scheduleVersion: row.scheduleVersion ?? null,
    staff: row.performedBy?.name
      ? { fullName: row.performedBy.name, email: row.performedBy.email ?? null, role: row.performedBy.role ?? null }
      : null,
    completedAt: row.completedAt,
    reopeningReason: row.reopeningReason ?? (row.action === 'REOPENED' ? row.reason : null) ?? null,
  };
}

// The steps of the history query that decide WHICH entries are listed, before they are sorted and paged.
// By this point each entry has its student attached as `studentDoc` and its staff details as `performedBy`.
// The filters (req 124) and the search (req 125) are applied at the marked place, in filterStages.
function selectionStages({ studentId, filters } = {}) {
  return [
    { $match: { action: { $in: SCHEDULE_ACTIONS }, ...(studentId ? { student: new mongoose.Types.ObjectId(String(studentId)) } : {}) } },
    { $lookup: { from: User.collection.name, localField: 'student', foreignField: '_id', as: 'studentDoc' } },
    { $unwind: '$studentDoc' },
    // Advising students only.
    { $match: { 'studentDoc.studentType': 'Advising' } },
    // The search (req 125) and the filters (req 124) narrow the entries here, before they are counted and paged.
    ...filterStages(filters),
  ];
}

// Which entries, in which order: newest first. The list below and the CSV export (req 126) both use exactly this,
// so what the page shows and what the file holds can never disagree.
function matchingStages({ studentId, filters } = {}) {
  return [...selectionStages({ studentId, filters }), { $sort: { completedAt: -1, _id: -1 } }];
}

// The fields of an entry that toHistoryEntry needs.
const ROW_FIELDS = { action: 1, student: 1, scheduleVersion: 1, completedAt: 1, reopeningReason: 1, reason: 1, performedBy: 1, 'studentDoc.studentId': 1, 'studentDoc.fullName': 1 };

// The history, newest first, one page at a time. Pass studentId to list one student's entries only, and
// filters (from readFilters) to narrow it: the total and the pages then count only the matching entries.
// Resolves to { entries, page, pageSize, total, totalPages, filters }.
async function listScheduleHistory({ studentId, page = 1, pageSize = DEFAULT_PAGE_SIZE, filters = {} } = {}) {
  const [result] = await WorkflowAction.aggregate([
    ...matchingStages({ studentId, filters }),
    {
      $facet: {
        rows: [
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          { $project: ROW_FIELDS },
        ],
        total: [{ $count: 'count' }],
      },
    },
  ]);

  const total = result?.total?.[0]?.count ?? 0;
  return {
    entries: (result?.rows ?? []).map(toHistoryEntry),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    filters: { action: filters.action ?? null, from: filters.fromText ?? null, to: filters.toText ?? null, search: filters.search ?? null },
  };
}

module.exports = {
  SCHEDULE_ACTIONS,
  MAX_PAGE_SIZE,
  ScheduleHistoryError,
  recordScheduleAction,
  listScheduleHistory,
  matchingStages,
  ROW_FIELDS,
  readPaging,
  readFilters,
  filterStages,
  startOfCairoDay,
  toHistoryEntry,
};
