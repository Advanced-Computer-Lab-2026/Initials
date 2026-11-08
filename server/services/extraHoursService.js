// Database work for Extra Credit Hours. The rules themselves live in extraHoursRules.js.

const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const { DECISIONS, SETTLEMENT_STATUSES } = require('../models/ExtraHoursRequest');
const { checkEligibility, calculateCost, isActive } = require('./extraHoursRules');
const { createNotification } = require('./notificationService');

// Same format as Student.studentId (see models/Student.js): 2 digits, a dash, 4 or 5 digits.
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;

// A MongoDB ObjectId is exactly 24 hex characters.
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Only these user fields are ever sent back, so passwords and reset codes can never leak.
const PUBLIC_USER_FIELDS = 'fullName email';
const PUBLIC_STUDENT_FIELDS = 'studentId fullName email';

// Req 86: the URL word for each settlement option and the value stored in the database.
// 'none' means no option chosen yet, which the model stores as null.
const SETTLEMENT_OPTION_FILTERS = { PayNow: 'PayNow', Defer: 'Defer', none: null };

// Req 86: every query parameter the list accepts. Anything else is rejected, so a typo
// like ?decison=Approved fails loudly instead of quietly returning every request.
const LIST_PARAMS = ['studentId', 'advisor', 'decision', 'settlementOption', 'settlementStatus', 'page', 'limit'];

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Req 88: students see only Coordinator-approved requests (this includes ones later Paid or Deferred).
const STUDENT_VISIBLE_DECISIONS = ['Approved'];
const MINE_PARAMS = ['decision'];

// Req 87: the decisions a coordinator can make, and the note length we accept.
const COORDINATOR_DECISIONS = ['Approved', 'Rejected'];
const DECISION_BODY_FIELDS = ['decision', 'note'];
const MAX_NOTE_LENGTH = 500;

// details (optional) is sent back alongside the message, e.g. { reasons: [...] }.
function httpError(statusCode, message, details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (details) error.details = details;
  return error;
}

function toUserSummary(user) {
  if (!user) return null;
  return { id: user._id, fullName: user.fullName, email: user.email };
}

// A populated ref is an object with fields; an unpopulated one is just the id.
function toRefSummary(ref, fields) {
  if (!ref) return null;
  if (!ref._id) return { id: ref };
  const summary = { id: ref._id };
  for (const field of fields) summary[field] = ref[field];
  return summary;
}

function toRequestView(request) {
  return {
    id: request._id,
    advisor: toUserSummary(request.advisor),
    term: toRefSummary(request.term, ['academicYear', 'season']),
    courses: request.courses.map((c) => ({
      course: toRefSummary(c.course, ['courseCode', 'name']),
      creditHours: c.creditHours,
      isRepeat: c.isRepeat,
      pricePerHour: c.pricePerHour,
      subtotal: c.subtotal,
    })),
    totalHours: request.totalHours,
    totalCost: request.totalCost,
    eligibility: request.eligibility ?? null,
    decision: request.decision,
    decisionNote: request.decisionNote ?? null,
    decidedBy: toUserSummary(request.decidedBy),
    decidedAt: request.decidedAt ?? null,
    withdrawnAt: request.withdrawnAt ?? null,
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
    settledAt: request.settledAt ?? null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

// Used by req 85 and req 86. Throws 400 for a missing or badly formatted ID.
function parseStudentId(rawStudentId) {
  const studentId = typeof rawStudentId === 'string' ? rawStudentId.trim() : '';
  if (!studentId) {
    throw httpError(400, 'Enter a student ID, for example 64-12345.');
  }
  if (!STUDENT_ID_PATTERN.test(studentId)) {
    throw httpError(400, 'Student ID must look like 64-12345.');
  }
  return studentId;
}

// Throws 404 when the ID is well formed but no student has it.
async function findStudentByStudentId(studentId, fields) {
  const student = await Student.findOne({ studentId }).select(fields).lean();
  if (!student) {
    throw httpError(404, 'No student found with this ID.');
  }
  return student;
}

// Course and Term are teammates' models that are not on every branch yet.
// Populate them only when they are loaded; otherwise the ids are returned.
function populateCourseAndTerm(query) {
  let populated = query;
  const loadedModels = mongoose.modelNames();
  if (loadedModels.includes('Course')) populated = populated.populate('courses.course', 'courseCode name');
  if (loadedModels.includes('Term')) populated = populated.populate('term', 'academicYear season');
  return populated;
}

function populateRequestRefs(query) {
  return populateCourseAndTerm(
    query.populate('advisor', PUBLIC_USER_FIELDS).populate('decidedBy', PUBLIC_USER_FIELDS)
  );
}

// Req 85: every extra-hours request of one student, found by their student ID, newest first.
async function searchRequestsByStudentId(rawStudentId) {
  const studentId = parseStudentId(rawStudentId);
  const student = await findStudentByStudentId(
    studentId,
    'studentId fullName email studentType currentSemester'
  );

  const requests = await populateRequestRefs(
    ExtraHoursRequest.find({ student: student._id }).sort({ createdAt: -1 })
  ).lean();

  return {
    student: {
      id: student._id,
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      studentType: student.studentType,
      currentSemester: student.currentSemester,
    },
    requests: requests.map(toRequestView),
  };
}

// Reads one optional text parameter. Missing or blank means "not filtered" (the 'All' choice).
// Repeated parameters (?decision=A&decision=B) arrive as arrays, which are rejected.
function readTextParam(query, name) {
  const value = query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw httpError(400, `${name} must be given once, as a single value.`);
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

// Checks one value against its allowed list (exact match, so 'approved' is rejected).
function readEnumParam(query, name, allowed) {
  const value = readTextParam(query, name);
  if (value === undefined) return undefined;
  if (!allowed.includes(value)) {
    throw httpError(400, `Invalid ${name} '${value}'. Allowed values: ${allowed.join(', ')}.`);
  }
  return value;
}

// max is optional: without it, any whole number from min upwards is accepted.
function readWholeNumberParam(query, name, { min, max = Number.MAX_SAFE_INTEGER, fallback }) {
  const value = readTextParam(query, name);
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < min || number > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? `of ${min} or more` : `from ${min} to ${max}`;
    throw httpError(400, `${name} must be a whole number ${range}.`);
  }
  return number;
}

// Req 86 (with req 85's student ID search): turns the URL query into a Mongo filter.
// Only parameters that are present are added, so with no parameters the filter is {} (all requests).
async function buildListFilter(query) {
  const unknown = Object.keys(query).filter((name) => !LIST_PARAMS.includes(name));
  if (unknown.length > 0) {
    throw httpError(400, `Unknown parameter '${unknown[0]}'. Allowed parameters: ${LIST_PARAMS.join(', ')}.`);
  }

  const filter = {};

  const rawStudentId = readTextParam(query, 'studentId');
  if (rawStudentId !== undefined) {
    const student = await findStudentByStudentId(parseStudentId(rawStudentId), '_id');
    filter.student = student._id;
  }

  const advisor = readTextParam(query, 'advisor');
  if (advisor !== undefined) {
    if (!OBJECT_ID_PATTERN.test(advisor)) {
      throw httpError(400, `Invalid advisor '${advisor}'. It must be a 24-character advisor id.`);
    }
    filter.advisor = advisor;
  }

  const decision = readEnumParam(query, 'decision', DECISIONS);
  if (decision !== undefined) filter.decision = decision;

  const settlementOption = readEnumParam(query, 'settlementOption', Object.keys(SETTLEMENT_OPTION_FILTERS));
  if (settlementOption !== undefined) filter.settlementOption = SETTLEMENT_OPTION_FILTERS[settlementOption];

  const settlementStatus = readEnumParam(query, 'settlementStatus', SETTLEMENT_STATUSES);
  if (settlementStatus !== undefined) filter.settlementStatus = settlementStatus;

  return filter;
}

function toStudentSummary(student) {
  if (!student) return null;
  if (!student._id) return { id: student };
  return { id: student._id, studentId: student.studentId, fullName: student.fullName, email: student.email };
}

// Req 86: GET /api/extra-hours. Filters can be combined; a request must match ALL of them.
async function listRequests(query = {}) {
  const page = readWholeNumberParam(query, 'page', { min: 1, fallback: 1 });
  const limit = readWholeNumberParam(query, 'limit', { min: 1, max: MAX_PAGE_SIZE, fallback: DEFAULT_PAGE_SIZE });
  const filter = await buildListFilter(query);

  // _id breaks ties between requests created in the same millisecond, so pages never overlap.
  const [total, requests] = await Promise.all([
    ExtraHoursRequest.countDocuments(filter),
    populateRequestRefs(
      ExtraHoursRequest.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('student', PUBLIC_STUDENT_FIELDS)
    ).lean(),
  ]);

  return {
    requests: requests.map((r) => ({ ...toRequestView(r), student: toStudentSummary(r.student) })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

// Req 86: advisors for the coordinator's Advisor dropdown. Inactive advisors are included
// because their old requests can still be filtered.
async function listAdvisors() {
  const advisors = await User.find({ role: 'advisor' })
    .select(PUBLIC_USER_FIELDS)
    .sort({ fullName: 1, email: 1 })
    .lean();
  return { advisors: advisors.map(toUserSummary) };
}

// Req 87: checks the PATCH body. Returns { decision, note } or throws 400.
function parseDecisionBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Send a JSON body with decision and note.');
  }
  const unknown = Object.keys(body).filter((name) => !DECISION_BODY_FIELDS.includes(name));
  if (unknown.length > 0) {
    throw httpError(400, `Unknown field '${unknown[0]}'. Only decision and note can be sent.`);
  }

  const { decision, note } = body;
  if (typeof decision !== 'string' || !COORDINATOR_DECISIONS.includes(decision)) {
    throw httpError(400, `decision must be one of: ${COORDINATOR_DECISIONS.join(', ')}.`);
  }
  const trimmedNote = typeof note === 'string' ? note.trim() : '';
  if (!trimmedNote) {
    throw httpError(400, 'A response note is required.');
  }
  if (trimmedNote.length > MAX_NOTE_LENGTH) {
    throw httpError(400, `The note must be at most ${MAX_NOTE_LENGTH} characters (it has ${trimmedNote.length}).`);
  }
  return { decision, note: trimmedNote };
}

// Req 95: builds one history entry. Every code path that changes a request's decision,
// settlement option or settlement status (reqs 83, 87, 90-94, 96) should push one of these
// in the same update as the change.
function historyEntry({ at = new Date(), event, decision, settlementOption = null, settlementStatus, note, by }) {
  const entry = { at, event, decision, settlementOption, settlementStatus, by };
  if (note) entry.note = note;
  return entry;
}

// Req 87: re-runs the req 83 rules with the student's CURRENT data before approving.
// Returns the fields to save, or throws 400 (with reasons) if the student is no longer eligible.
async function confirmEligibility(request) {
  // gpa is not in Student.js on this branch yet, but teammates' data stores it on the
  // student document, so it is read straight from the database with lean().
  const student = await Student.findById(request.student).select('currentSemester gpa').lean();
  if (!student) {
    throw httpError(409, 'The student on this request no longer exists.');
  }
  if (typeof student.gpa !== 'number' || student.gpa < 0.7 || student.gpa > 5) {
    throw httpError(400, 'This student has no valid GPA on record, so eligibility cannot be confirmed.');
  }

  // The advisor answers this when creating the request (req 83 decision); it is not stored anywhere else.
  const graduatingWithinYear = request.eligibility?.graduatingWithinYear;
  if (typeof graduatingWithinYear !== 'boolean') {
    throw httpError(400, "This request has no 'graduating within one year' answer from the advisor, so eligibility cannot be confirmed.");
  }

  // Hours the student already has from other ACTIVE requests (Paid or Deferred) in the same term.
  // term: null also matches requests saved without a term.
  const otherRequests = await ExtraHoursRequest.find({
    student: request.student,
    term: request.term ?? null,
    _id: { $ne: request._id },
  })
    .select('settlementStatus totalHours')
    .lean();
  const currentExtraHours = otherRequests.filter(isActive).reduce((sum, r) => sum + r.totalHours, 0);

  // Prices always come from config. Course credit hours and repeat flags are the ones saved on the
  // request, because the Course and CourseResult models are not on this branch yet.
  const priced = calculateCost(
    request.courses.map((c) => ({ course: c.course, creditHours: c.creditHours, isRepeat: c.isRepeat }))
  );

  const result = checkEligibility(
    { semester: student.currentSemester, gpa: student.gpa, graduatingWithinYear, currentExtraHours },
    priced.totalHours
  );
  if (!result.passed) {
    throw httpError(400, 'This student is no longer eligible for these extra hours.', { reasons: result.reasons });
  }

  return {
    courses: priced.courses,
    totalHours: priced.totalHours,
    totalCost: priced.totalCost,
    eligibility: {
      semester: student.currentSemester,
      gpa: student.gpa,
      onProbation: result.onProbation,
      standardAllowance: result.standardAllowance,
      currentExtraHours,
      graduatingWithinYear,
      maxTotalAllowed: result.maxTotalAllowed,
      passed: true,
      reasons: [],
    },
  };
}

// The decision is already saved, so a failed notification is logged instead of failing the request.
async function notifyStudentOfDecision(request) {
  try {
    const approved = request.decision === 'Approved';
    await createNotification({
      recipient: request.student._id ?? request.student,
      type: 'extra-hours-decision',
      title: approved ? 'Extra-hours request approved' : 'Extra-hours request rejected',
      message: approved
        ? `Your request for ${request.totalHours} extra hours (EGP ${request.totalCost}) was approved. ` +
          `Choose a payment option to activate the hours. Coordinator note: ${request.decisionNote}`
        : `Your request for ${request.totalHours} extra hours was rejected. Coordinator note: ${request.decisionNote}`,
    });
    return true;
  } catch (error) {
    console.error('Failed to notify student of extra-hours decision:', error);
    return false;
  }
}

// Req 87: PATCH /api/extra-hours/:id/decision. Approval only makes the request ready to settle;
// it never touches the student's schedule, courses or credit hours (see isActive in extraHoursRules.js).
async function decideRequest(id, body, coordinatorId) {
  if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
    throw httpError(400, 'Invalid request id.');
  }
  const { decision, note } = parseDecisionBody(body);

  const request = await ExtraHoursRequest.findById(id).lean();
  if (!request) {
    throw httpError(404, 'Extra-hours request not found.');
  }
  if (request.decision !== 'Pending') {
    throw httpError(409, 'This request has already been decided or withdrawn.');
  }

  const update = { decision, decisionNote: note, decidedBy: coordinatorId, decidedAt: new Date() };
  let costChanged = false;
  if (decision === 'Approved') {
    const confirmed = await confirmEligibility(request);
    costChanged = confirmed.totalCost !== request.totalCost || confirmed.totalHours !== request.totalHours;
    Object.assign(update, confirmed, { settlementStatus: 'AwaitingPaymentChoice' });
  }

  // Req 95: the history entry is written in the same update, so it can never be missing or extra.
  const entry = historyEntry({
    at: update.decidedAt,
    event: 'Decided',
    decision,
    settlementOption: request.settlementOption,
    settlementStatus: update.settlementStatus ?? request.settlementStatus,
    note,
    by: { user: coordinatorId, role: 'coordinator' },
  });

  // One atomic write: it only succeeds while the request is still Pending, so if two coordinators
  // decide at the same moment (or the advisor withdraws it), exactly one wins and the other gets 409.
  const saved = await populateRequestRefs(
    ExtraHoursRequest.findOneAndUpdate(
      { _id: id, decision: 'Pending' },
      { $set: update, $push: { history: entry } },
      { returnDocument: 'after', runValidators: true }
    ).populate('student', PUBLIC_STUDENT_FIELDS)
  ).lean();
  if (!saved) {
    throw httpError(409, 'This request has already been decided or withdrawn.');
  }

  const studentNotified = await notifyStudentOfDecision(saved);

  return {
    message: decision === 'Approved' ? 'Request approved. It is now awaiting the student\'s payment choice.' : 'Request rejected.',
    costChanged,
    studentNotified,
    request: { ...toRequestView(saved), student: toStudentSummary(saved.student) },
  };
}

// Req 88: the route already checks role 'student'; only Advising students may continue.
async function requireAdvisingStudent(userId) {
  const student = await Student.findById(userId).select('studentType').lean();
  if (!student || student.studentType !== 'Advising') {
    throw httpError(403, 'Only advising students can view extra-hours requests.');
  }
}

// What a student sees: the itemized cost and the decision, but not the internal eligibility
// check, the advisor's or coordinator's account details, or other students' data.
// courseCode and name stay null until the Course model is on this branch.
function toStudentRequestView(request) {
  return {
    id: request._id,
    term: toRefSummary(request.term, ['academicYear', 'season']),
    courses: request.courses.map((c) => ({
      courseId: c.course?._id ?? c.course,
      courseCode: c.course?.courseCode ?? null,
      name: c.course?.name ?? null,
      creditHours: c.creditHours,
      isRepeat: c.isRepeat,
      pricePerHour: c.pricePerHour,
      subtotal: c.subtotal,
    })),
    totalHours: request.totalHours,
    totalCost: request.totalCost,
    decisionNote: request.decisionNote ?? null,
    decidedAt: request.decidedAt ?? null,
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
  };
}

// Req 88: GET /api/extra-hours/mine. The student always comes from the login token, never the URL.
async function listMyRequests(userId, query = {}) {
  await requireAdvisingStudent(userId);

  const unknown = Object.keys(query).filter((name) => !MINE_PARAMS.includes(name));
  if (unknown.length > 0) {
    throw httpError(400, `Unknown parameter '${unknown[0]}'. Allowed parameters: ${MINE_PARAMS.join(', ')}.`);
  }
  // Only 'Approved' is accepted, and it is applied whether or not it was sent.
  readEnumParam(query, 'decision', STUDENT_VISIBLE_DECISIONS);

  const requests = await populateCourseAndTerm(
    ExtraHoursRequest.find({ student: userId, decision: { $in: STUDENT_VISIBLE_DECISIONS } }).sort({
      decidedAt: -1,
      _id: -1,
    })
  ).lean();

  return { requests: requests.map(toStudentRequestView) };
}

// Req 88: GET /api/extra-hours/mine/:id. Someone else's request, or one that is not approved,
// gives the same 404 as a missing one, so the student cannot learn that it exists.
async function getMyRequest(userId, id) {
  await requireAdvisingStudent(userId);
  if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
    throw httpError(400, 'Invalid request id.');
  }

  const request = await populateCourseAndTerm(
    ExtraHoursRequest.findOne({ _id: id, student: userId, decision: { $in: STUDENT_VISIBLE_DECISIONS } })
  ).lean();
  if (!request) {
    throw httpError(404, 'Extra-hours request not found.');
  }
  return { request: toStudentRequestView(request) };
}

// Req 95: requests saved before the history list existed have no entries (or only later ones).
// Rebuild the missing steps from the dates the request already stores; these are marked
// reconstructed because the status at the time is our best guess, not a recorded fact.
function withReconstructedHistory(request) {
  const stored = (request.history ?? []).map((entry) => ({ ...entry, reconstructed: false }));
  const has = (event) => stored.some((entry) => entry.event === event);
  const rebuilt = [];

  if (!has('Submitted') && request.createdAt) {
    rebuilt.push({
      at: request.createdAt,
      event: 'Submitted',
      decision: 'Pending',
      settlementOption: null,
      settlementStatus: 'NotApplicable',
      by: { user: request.advisor, role: 'advisor' },
    });
  }
  if (!has('Decided') && request.decidedAt && ['Approved', 'Rejected'].includes(request.decision)) {
    rebuilt.push({
      at: request.decidedAt,
      event: 'Decided',
      decision: request.decision,
      settlementOption: null,
      settlementStatus: request.decision === 'Approved' ? 'AwaitingPaymentChoice' : 'NotApplicable',
      note: request.decisionNote,
      by: { user: request.decidedBy, role: 'coordinator' },
    });
  }
  if (!has('Withdrawn') && request.withdrawnAt) {
    rebuilt.push({
      at: request.withdrawnAt,
      event: 'Withdrawn',
      decision: 'Withdrawn',
      settlementOption: null,
      settlementStatus: 'NotApplicable',
      by: { user: request.advisor, role: 'advisor' },
    });
  }
  if (!has('SettlementStatusChanged') && request.settledAt) {
    rebuilt.push({
      at: request.settledAt,
      event: 'SettlementStatusChanged',
      decision: request.decision,
      settlementOption: request.settlementOption,
      settlementStatus: request.settlementStatus,
      by: { role: 'system' },
    });
  }

  return [...stored, ...rebuilt.map((entry) => ({ ...entry, reconstructed: true }))].sort(
    (a, b) => new Date(a.at) - new Date(b.at)
  );
}

// Req 95: who may see a request's history. Anything they may not see gives the same 404 as a
// missing request, so nobody learns that someone else's request exists.
function assertCanViewHistory(request, user) {
  if (!request) throw httpError(404, 'Extra-hours request not found.');
  if (user.role === 'coordinator') return;
  if (user.role === 'advisor' && String(request.advisor) === String(user._id)) return;
  if (user.role === 'student' && String(request.student) === String(user._id)) return;
  throw httpError(404, 'Extra-hours request not found.');
}

// Req 95: GET /api/extra-hours/:id/history for the coordinator, the submitting advisor and the
// advising student who owns the request. Staff see who acted by name; students see only the role.
async function getRequestHistory(id, user) {
  if (!['coordinator', 'advisor', 'student'].includes(user?.role)) {
    throw httpError(403, 'Access denied for this role');
  }
  // Only advising students have extra-hours requests (403 for normal students, as in req 88).
  if (user.role === 'student') await requireAdvisingStudent(user._id);
  if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
    throw httpError(400, 'Invalid request id.');
  }

  const request = await ExtraHoursRequest.findById(id)
    .select(
      'student advisor decision decisionNote decidedBy decidedAt withdrawnAt settlementOption ' +
        'settlementStatus settledAt totalHours totalCost history createdAt'
    )
    .lean();
  assertCanViewHistory(request, user);

  const entries = withReconstructedHistory(request);
  const isStaff = user.role !== 'student';

  let names = new Map();
  if (isStaff) {
    const ids = [...new Set(entries.map((e) => e.by?.user).filter(Boolean).map(String))];
    if (ids.length > 0) {
      const users = await User.find({ _id: { $in: ids } }).select('fullName').lean();
      names = new Map(users.map((u) => [String(u._id), u.fullName ?? null]));
    }
  }

  return {
    request: {
      id: request._id,
      decision: request.decision,
      settlementOption: request.settlementOption,
      settlementStatus: request.settlementStatus,
      totalHours: request.totalHours,
      totalCost: request.totalCost,
    },
    history: entries.map((entry) => ({
      at: entry.at,
      event: entry.event,
      decision: entry.decision,
      settlementOption: entry.settlementOption ?? null,
      settlementStatus: entry.settlementStatus,
      note: entry.note ?? null,
      by: isStaff
        ? { role: entry.by?.role ?? null, name: names.get(String(entry.by?.user)) ?? null }
        : { role: entry.by?.role ?? null },
      reconstructed: entry.reconstructed,
    })),
  };
}

module.exports = {
  searchRequestsByStudentId,
  listRequests,
  listAdvisors,
  decideRequest,
  listMyRequests,
  getMyRequest,
  getRequestHistory,
  historyEntry,
};
