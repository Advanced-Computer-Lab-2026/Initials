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
async function recordScheduleAction({ studentId, action, staff, reason, completedAt }) {
  if (!SCHEDULE_ACTIONS.includes(action)) {
    throw new ScheduleHistoryError('INVALID_ACTION', `Action must be one of: ${SCHEDULE_ACTIONS.join(', ')}.`);
  }
  const performedBy = staffSnapshot(staff);

  const student = await Student.findById(studentId).select('studentType').lean();
  if (!student) throw new ScheduleHistoryError('STUDENT_NOT_FOUND', 'Student not found.');
  if (student.studentType !== 'Advising') {
    throw new ScheduleHistoryError('NOT_ADVISING_STUDENT', 'Only advising students have a schedule history.');
  }

  const reopeningReason = action === 'REOPENED' && typeof reason === 'string' ? reason.trim() : '';
  if (action === 'REOPENED' && !reopeningReason) {
    throw new ScheduleHistoryError('REASON_REQUIRED', 'A reason is required to reopen a schedule.');
  }

  const [latest, processedCount] = await Promise.all([
    WorkflowAction.findOne({ student: student._id, action: { $in: SCHEDULE_ACTIONS } }).sort({ completedAt: -1, _id: -1 }).lean(),
    WorkflowAction.countDocuments({ student: student._id, action: 'PROCESSED' }),
  ]);

  let scheduleVersion;
  if (action === 'PROCESSED') {
    if (latest?.action === 'PROCESSED') {
      throw new ScheduleHistoryError('ALREADY_PROCESSED', 'This schedule is already processed. Reopen it first.');
    }
    scheduleVersion = processedCount + 1;
  } else {
    if (latest?.action !== 'PROCESSED') {
      throw new ScheduleHistoryError('NOT_PROCESSED', 'Only a processed schedule can be reopened.');
    }
    scheduleVersion = processedCount;
  }

  try {
    const entry = await WorkflowAction.create({
      student: student._id,
      action,
      completedAt: completedAt ?? new Date(),
      performedBy,
      scheduleVersion,
      ...(action === 'REOPENED' ? { reopeningReason } : {}),
    });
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
    reopeningReason: row.reopeningReason ?? null,
  };
}

// The steps of the history query that decide WHICH entries are listed, before they are sorted and paged.
// By this point each entry has its student attached as `studentDoc` and its staff details as `performedBy`.
// Search and filters (reqs 124 and 125) add their $match stages at the marked place.
function selectionStages({ studentId } = {}) {
  return [
    { $match: { action: { $in: SCHEDULE_ACTIONS }, ...(studentId ? { student: new mongoose.Types.ObjectId(String(studentId)) } : {}) } },
    { $lookup: { from: User.collection.name, localField: 'student', foreignField: '_id', as: 'studentDoc' } },
    { $unwind: '$studentDoc' },
    // Advising students only.
    { $match: { 'studentDoc.studentType': 'Advising' } },
    // <- reqs 124 and 125: add their search and filter $match stages here.
  ];
}

// The history, newest first, one page at a time. Pass studentId to list one student's entries only.
// Resolves to { entries, page, pageSize, total, totalPages }.
async function listScheduleHistory({ studentId, page = 1, pageSize = DEFAULT_PAGE_SIZE } = {}) {
  const [result] = await WorkflowAction.aggregate([
    ...selectionStages({ studentId }),
    { $sort: { completedAt: -1, _id: -1 } },
    {
      $facet: {
        rows: [
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          { $project: { action: 1, student: 1, scheduleVersion: 1, completedAt: 1, reopeningReason: 1, performedBy: 1, 'studentDoc.studentId': 1, 'studentDoc.fullName': 1 } },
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
  };
}

module.exports = {
  SCHEDULE_ACTIONS,
  MAX_PAGE_SIZE,
  ScheduleHistoryError,
  recordScheduleAction,
  listScheduleHistory,
  readPaging,
  toHistoryEntry,
};
