// Database work for Extra Credit Hours. The rules themselves live in extraHoursRules.js.

const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const ExtraHoursApproval = require('../models/ExtraHoursApproval');
const { DECISIONS, SETTLEMENT_STATUSES } = require('../models/ExtraHoursRequest');
const { checkEligibility, calculateCost } = require('./extraHoursRules');
const notifications = require('./notificationDispatcher');
const { loadRequestableCourseContext } = require('./extraHoursCourseSelection');
const { summarizeDraft } = require('./extraHoursDraftSummary');
const { loadPlanExtraHours } = require('./graduationPlanExtraHours');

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

// Req 90: the two settlement options a student can choose, and the body fields accepted.
const STUDENT_SETTLEMENT_OPTIONS = ['PayNow', 'Defer'];
const SETTLEMENT_BODY_FIELDS = ['option', 'confirm'];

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
    graduationPlan: request.graduationPlan || null,
    courses: request.courses.map((c) => ({
      course: toRefSummary(c.course, ['courseCode', 'name']),
      creditHours: c.creditHours,
      requestedHours: c.requestedHours ?? c.creditHours,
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

// Teammates' Course, CourseResult and Term models are not on this branch yet, but their data is
// in the shared database. Until the models arrive, these collections are READ directly (never
// written). Ids may be stored as ObjectIds or strings, so lookups match both forms.
const rawCollection = (name) => mongoose.connection.collection(name);
const isObjectId = (value) => value instanceof mongoose.Types.ObjectId;
const bothIdForms = (ids) => [...ids.map((id) => new mongoose.Types.ObjectId(String(id))), ...ids.map(String)];

// Reqs 84-88: fills in course code/name and the term on lean requests whose refs were not
// populated (because the model is not loaded). Unknown ids are left as they are.
async function fillCourseAndTerm(requests) {
  const list = (Array.isArray(requests) ? requests : [requests]).filter(Boolean);
  const courseIds = new Set();
  const termIds = new Set();
  for (const request of list) {
    for (const c of request.courses ?? []) if (isObjectId(c.course)) courseIds.add(String(c.course));
    if (isObjectId(request.term)) termIds.add(String(request.term));
  }

  const [courses, terms] = await Promise.all([
    courseIds.size
      ? rawCollection('courses').find({ _id: { $in: bothIdForms([...courseIds]) } }).project({ courseCode: 1, name: 1 }).toArray()
      : [],
    termIds.size
      ? rawCollection('terms').find({ _id: { $in: bothIdForms([...termIds]) } }).project({ academicYear: 1, season: 1 }).toArray()
      : [],
  ]);
  const courseById = new Map(courses.map((c) => [String(c._id), c]));
  const termById = new Map(terms.map((t) => [String(t._id), t]));

  for (const request of list) {
    for (const c of request.courses ?? []) {
      if (isObjectId(c.course) && courseById.has(String(c.course))) c.course = courseById.get(String(c.course));
    }
    if (isObjectId(request.term) && termById.has(String(request.term))) request.term = termById.get(String(request.term));
  }
  return requests;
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
  await fillCourseAndTerm(requests);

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
// forced (server-side only) adds conditions the caller cannot override, e.g. the advisor's own id.
async function listRequests(query = {}, forced = {}) {
  const page = readWholeNumberParam(query, 'page', { min: 1, fallback: 1 });
  const limit = readWholeNumberParam(query, 'limit', { min: 1, max: MAX_PAGE_SIZE, fallback: DEFAULT_PAGE_SIZE });
  const filter = { ...(await buildListFilter(query)), ...forced };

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
  await fillCourseAndTerm(requests);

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
  const advisors = await User.find({ role: 'ta', inAdvisingSystem: true })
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
  const draft = await buildRequestDraft(String(request.advisor), {
    student: String(request.student), term: String(request.term),
    ...(request.graduationPlan ? { graduationPlan: String(request.graduationPlan) } : {}),
    courses: request.courses.map(course => String(course.course)),
    graduatingWithinYear: request.eligibility?.graduatingWithinYear,
  }, { requireHours: false, excludeId: request._id });
  if (!draft.eligibility.passed) throw httpError(400, 'This student is no longer eligible for these extra hours.', { reasons: draft.eligibility.reasons });
  return {
    courses: draft.priced.courses, totalHours: draft.priced.totalHours,
    totalCost: draft.priced.totalCost, eligibility: draft.eligibility,
  };
}

// The decision is already saved, so a failed notification is logged instead of failing the request.
async function notifyStudentOfDecision(request) {
  const result = await notifications.safeEmit('EXTRA_HOURS_DECIDED', {
    studentId: request.student._id ?? request.student,
    dedupeKey: String(request._id),
    details: `${request.decision}: ${request.totalHours} extra hours. ${request.decisionNote}` +
      (request.decision === 'Approved' ? ' Choose a payment option to activate the hours.' : ''),
  });
  return result.delivered > 0;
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
  await fillCourseAndTerm(saved);

  // The payments feature consumes approved records only. Create one idempotently
  // from this approved request, keeping the coordinator's approved price frozen.
  if (decision === 'Approved') {
    await ExtraHoursApproval.updateOne(
      { sourceRequest: saved._id },
      { $setOnInsert: {
        sourceRequest: saved._id,
        ...(saved.graduationPlan ? { graduationPlan: saved.graduationPlan } : {}),
        student: saved.student?._id ?? saved.student,
        term: saved.term?._id ?? saved.term,
        approvedBy: saved.decidedBy?._id ?? saved.decidedBy,
        approvedAt: saved.decidedAt,
        hours: saved.totalHours,
        courses: saved.courses.map(course => course.course?._id ?? course.course),
        amountMinor: Math.round(saved.totalCost * 100),
        currency: 'EGP',
      } },
      { upsert: true, runValidators: true }
    );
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
// courseCode and name are null only if the course cannot be found (see fillCourseAndTerm).
function toStudentRequestView(request) {
  return {
    id: request._id,
    term: toRefSummary(request.term, ['academicYear', 'season']),
    graduationPlan: request.graduationPlan || null,
    courses: request.courses.map((c) => ({
      courseId: c.course?._id ?? c.course,
      courseCode: c.course?.courseCode ?? null,
      name: c.course?.name ?? null,
      creditHours: c.creditHours,
      requestedHours: c.requestedHours ?? c.creditHours,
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
  await fillCourseAndTerm(requests);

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
  await fillCourseAndTerm(request);
  return { request: toStudentRequestView(request) };
}

// Req 90: checks the POST body. Returns the option or throws 400.
function parseSettlementBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Send a JSON body with option and confirm.');
  }
  const unknown = Object.keys(body).filter((name) => !SETTLEMENT_BODY_FIELDS.includes(name));
  if (unknown.length > 0) {
    throw httpError(400, `Unknown field '${unknown[0]}'. Only option and confirm can be sent.`);
  }
  if (typeof body.option !== 'string' || !STUDENT_SETTLEMENT_OPTIONS.includes(body.option)) {
    throw httpError(400, `option must be one of: ${STUDENT_SETTLEMENT_OPTIONS.join(', ')}.`);
  }
  if (body.confirm !== true) {
    throw httpError(400, 'Please confirm your choice');
  }
  return body.option;
}

// Explains why a settlement choice cannot be made on this request (always a 409).
function settlementConflictMessage(request, option) {
  if (request.decision !== 'Approved') {
    return 'Only approved requests can be settled. This request is ' + request.decision.toLowerCase() + '.';
  }
  if (request.settlementStatus !== 'AwaitingPaymentChoice') {
    return 'This request is no longer awaiting a payment choice.';
  }
  if (request.settlementOption === option) {
    return option === 'PayNow' ? 'You have already chosen to pay now.' : 'You have already chosen to add this to your next installment.';
  }
  return 'This request changed while you were choosing. Refresh and try again.';
}

// Req 90: POST /api/extra-hours/mine/:id/settlement. The student confirms Pay now or Defer.
// Only the CHOICE is saved here: the request stays Awaiting Payment Choice, nothing is charged
// and the hours are not activated. Paying (req 91) or confirming the deferral (req 92) is what
// moves it to Paid or Deferred to Next Installment. The student may switch options while the
// request is still Awaiting Payment Choice.
async function chooseSettlement(userId, id, body) {
  await requireAdvisingStudent(userId);
  if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
    throw httpError(400, 'Invalid request id.');
  }
  const option = parseSettlementBody(body);

  // Someone else's request gives the same 404 as a missing one.
  const request = await ExtraHoursRequest.findOne({ _id: id, student: userId })
    .select('decision settlementOption settlementStatus totalCost')
    .lean();
  if (!request) {
    throw httpError(404, 'Extra-hours request not found.');
  }
  if (
    request.decision !== 'Approved' ||
    request.settlementStatus !== 'AwaitingPaymentChoice' ||
    request.settlementOption === option
  ) {
    throw httpError(409, settlementConflictMessage(request, option));
  }

  const entry = historyEntry({
    event: 'SettlementOptionChosen',
    decision: 'Approved',
    settlementOption: option,
    settlementStatus: 'AwaitingPaymentChoice',
    by: { user: userId, role: 'student' },
  });

  // One atomic write, filtered on the state we just checked, so a payment or a second click
  // landing at the same moment cannot also succeed (the loser gets 409).
  const saved = await populateCourseAndTerm(
    ExtraHoursRequest.findOneAndUpdate(
      {
        _id: id,
        student: userId,
        decision: 'Approved',
        settlementStatus: 'AwaitingPaymentChoice',
        settlementOption: { $ne: option },
      },
      { $set: { settlementOption: option }, $push: { history: entry } },
      { returnDocument: 'after', runValidators: true }
    )
  ).lean();
  if (!saved) {
    const current = await ExtraHoursRequest.findOne({ _id: id, student: userId })
      .select('decision settlementOption settlementStatus')
      .lean();
    throw httpError(409, current ? settlementConflictMessage(current, option) : 'Extra-hours request not found.');
  }
  await fillCourseAndTerm(saved);

  return {
    message:
      option === 'PayNow'
        ? 'You chose to pay now. Continue to payment to activate your extra hours.'
        : 'You chose to add this amount to your next installment. The deferral still has to be confirmed before your extra hours become active.',
    nextStep: option === 'PayNow' ? 'payment' : 'deferral',
    requestId: saved._id,
    amount: saved.totalCost,
    request: toStudentRequestView(saved),
  };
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
      by: { user: request.advisor, role: 'ta' },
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
      by: { user: request.advisor, role: 'ta' },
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
  if (user.role === 'ta' && user.inAdvisingSystem && String(request.advisor) === String(user._id)) return;
  if (user.role === 'student' && String(request.student) === String(user._id)) return;
  throw httpError(404, 'Extra-hours request not found.');
}

// Req 95: GET /api/extra-hours/:id/history for the coordinator, the submitting advisor and the
// advising student who owns the request. Staff see who acted by name; students see only the role.
async function getRequestHistory(id, user) {
  if (!['coordinator', 'ta', 'student'].includes(user?.role)) {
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

// ---------------------------------------------------------------------------------------------
// Req 83: an advisor requests extra credit hours for one of their advising students.
// ---------------------------------------------------------------------------------------------

const CREATE_BODY_FIELDS = ['student', 'term', 'graduationPlan', 'courses', 'requestedHours', 'graduatingWithinYear'];
const MAX_COURSES_PER_REQUEST = 10;

// Checks the body. requestedHours is required to create a request, optional for a preview.
function parseCreateBody(body, { requireHours }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Send a JSON body with student, courses, requestedHours and graduatingWithinYear.');
  }
  const unknown = Object.keys(body).filter((name) => !CREATE_BODY_FIELDS.includes(name));
  if (unknown.length > 0) {
    throw httpError(400, `Unknown field '${unknown[0]}'. Allowed fields: ${CREATE_BODY_FIELDS.join(', ')}.`);
  }

  const { student, courses, requestedHours, graduatingWithinYear } = body;
  if (typeof student !== 'string' || !OBJECT_ID_PATTERN.test(student)) {
    throw httpError(400, 'student must be the id of one of your advising students.');
  }
  if (!Array.isArray(courses) || courses.length === 0) {
    throw httpError(400, 'Choose at least one course.');
  }
  if (courses.length > MAX_COURSES_PER_REQUEST) {
    throw httpError(400, `Choose at most ${MAX_COURSES_PER_REQUEST} courses.`);
  }
  if (!courses.every((id) => typeof id === 'string' && OBJECT_ID_PATTERN.test(id))) {
    throw httpError(400, 'courses must be a list of course ids.');
  }
  const courseIds = courses.map((id) => id.toLowerCase());
  if (new Set(courseIds).size !== courseIds.length) {
    throw httpError(400, 'The same course cannot be chosen twice.');
  }
  if (typeof graduatingWithinYear !== 'boolean') {
    throw httpError(400, 'graduatingWithinYear must be true or false.');
  }
  if (requireHours || requestedHours !== undefined) {
    if (!Number.isInteger(requestedHours) || requestedHours < 1) {
      throw httpError(400, 'requestedHours must be a whole number of 1 or more.');
    }
  }
  if (body.term !== undefined && (typeof body.term !== 'string' || !OBJECT_ID_PATTERN.test(body.term))) throw httpError(400, 'Choose a valid academic term.');
  if (body.graduationPlan !== undefined && (typeof body.graduationPlan !== 'string' || !OBJECT_ID_PATTERN.test(body.graduationPlan))) throw httpError(400, 'Choose a valid graduation plan.');
  return { studentId: student, termId: body.term, graduationPlan: body.graduationPlan, courseIds, requestedHours, graduatingWithinYear };
}

// Schedule requests always use the current term. Graduation plans use their saved plan term.
async function findRequestTerm(termId, graduationPlan) {
  if (graduationPlan && !termId) throw httpError(400, 'Choose a term from the graduation-plan draft.');
  const term = await rawCollection('terms').findOne(
    graduationPlan ? { _id: new mongoose.Types.ObjectId(termId) } : { isCurrent: true },
    { projection: { academicYear: 1, season: 1 } }
  );
  if (!term) {
    throw httpError(409, termId ? 'The selected academic term no longer exists. Choose another saved draft.' : 'No current term is set, so extra hours cannot be requested yet.');
  }
  if (!graduationPlan && termId && String(term._id) !== String(termId)) throw httpError(409, 'Schedule extra-hours requests must use the current academic term. Graduation-plan requests must be opened from the saved plan.');
  return term;
}

const courseText = (course) => (course.courseCode ? `${course.courseCode} ${course.name ?? ''}`.trim() : String(course._id));

async function requestStudent(advisorId, studentId) {
  if (typeof studentId !== 'string' || !OBJECT_ID_PATTERN.test(studentId)) {
    throw httpError(400, 'Choose an advising student first.');
  }
  const student = await Student.findById(studentId)
    .select('studentId fullName email studentType advisor currentSemester gpa major curriculum')
    .lean();
  if (!student) {
    throw httpError(404, 'Student not found.');
  }
  if (student.studentType !== 'Advising') {
    throw httpError(400, 'Extra hours can only be requested for advising students.');
  }
  // User decision: only the student's assigned advisor may request extra hours for them.
  if (String(student.advisor) !== String(advisorId)) {
    throw httpError(403, "Only the student's assigned advisor can request extra hours for them.");
  }
  return student;
}

async function buildRequestDraft(advisorId, body, { requireHours, excludeId }) {
  const input = parseCreateBody(body, { requireHours });
  const student = await requestStudent(advisorId, input.studentId);

  const term = await findRequestTerm(input.termId, input.graduationPlan);

  // User decision: one open request (Pending, or Approved and awaiting payment) per student per term.
  const open = await ExtraHoursRequest.exists({
    student: student._id,
    term: term._id,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: [{ decision: 'Pending' }, { decision: 'Approved', settlementStatus: 'AwaitingPaymentChoice' }],
  });
  if (open) {
    throw httpError(409, 'This student already has an open extra-hours request this term. It must be decided, settled or withdrawn first.');
  }

  // Credit hours always come from the course in the database, never from the client.
  const context = input.graduationPlan
    ? await loadPlanExtraHours(student, advisorId, input.graduationPlan, term)
    : await loadRequestableCourseContext(student, term);
  const { courses, selection, schedule } = context;
  const courseById = new Map(courses.map((c) => [String(c._id).toLowerCase(), c]));
  const missing = input.courseIds.filter((id) => !courseById.has(id));
  if (missing.length > 0) {
    throw httpError(400, 'Choose courses from the selected draft. Completed or unavailable courses cannot be requested.');
  }
  const summary = input.graduationPlan ? context.summary : summarizeDraft(selection, schedule, input.courseIds.map(id => courseById.get(id)));
  for (const course of courses) {
    if (!input.courseIds.includes(String(course._id).toLowerCase())) continue;
    if (!Number.isInteger(course.creditHours) || course.creditHours < 1) {
      throw httpError(400, `${courseText(course)} has no valid credit hours.`);
    }
  }

  // User decision: a failed result makes the course a repeat; a passed course cannot be requested;
  // no result means a new course.
  const results = await rawCollection('courseresults')
    .find({ student: { $in: bothIdForms([student._id]) }, course: { $in: bothIdForms(input.courseIds) } })
    .project({ course: 1, outcome: 1 })
    .toArray();
  const outcomes = new Map();
  for (const result of results) {
    const key = String(result.course).toLowerCase();
    if (!outcomes.has(key)) outcomes.set(key, new Set());
    outcomes.get(key).add(result.outcome);
  }
  const passed = input.courseIds.filter((id) => outcomes.get(id)?.has('passed'));
  if (passed.length > 0) {
    throw httpError(400, `The student has already passed ${passed.map((id) => courseText(courseById.get(id))).join(', ')}.`);
  }

  if (summary.requestedHours === 0) throw httpError(400, 'This saved draft does not need any additional extra hours.');
  const priced = calculateCost(
    input.courseIds.map((id) => ({
      course: courseById.get(id)._id,
      creditHours: courseById.get(id).creditHours,
      isRepeat: Boolean(outcomes.get(id)?.has('failed')),
    })), summary.requestedHours
  );
  if (input.requestedHours !== undefined && input.requestedHours !== priced.totalHours) {
    throw httpError(409, `The saved draft needs ${priced.totalHours} extra hours. Refresh the request before continuing.`);
  }

  // User decision: probation is GPA 3.70 or above, so a GPA is needed to check eligibility.
  if (typeof student.gpa !== 'number' || student.gpa < 0.7 || student.gpa > 5) {
    throw httpError(400, 'This student has no valid GPA on record, so eligibility cannot be checked.');
  }

  const currentExtraHours = summary.currentExtraHours;
  // Throws 400 for semesters 1-2, which have no standard allowance (user decision).
  const result = checkEligibility(
    {
      semester: student.currentSemester,
      gpa: student.gpa,
      graduatingWithinYear: input.graduatingWithinYear,
      currentExtraHours,
      selectedHours: summary.projectedHours,
    },
    priced.totalHours
  );

  return {
    student,
    term,
    graduationPlan: input.graduationPlan,
    priced,
    courseById,
    eligibility: {
      semester: student.currentSemester,
      gpa: student.gpa,
      onProbation: result.onProbation,
      standardAllowance: result.standardAllowance,
      currentExtraHours,
      selectedHours: summary.selectedHours,
      projectedHours: summary.projectedHours,
      extraHoursNeeded: summary.extraHoursNeeded,
      requestedHours: priced.totalHours,
      graduatingWithinYear: input.graduatingWithinYear,
      maxTotalAllowed: result.maxTotalAllowed,
      passed: result.passed,
      reasons: result.reasons,
    },
  };
}

// Req 83: POST /api/extra-hours/preview. Same checks as creating, but nothing is saved, and an
// ineligible student is reported (eligible: false + reasons) instead of being an error.
async function previewRequest(advisorId, body) {
  const draft = await buildRequestDraft(advisorId, body, { requireHours: false });
  return {
    eligible: draft.eligibility.passed,
    reasons: draft.eligibility.reasons,
    student: toStudentSummary(draft.student),
    term: toRefSummary(draft.term, ['academicYear', 'season']),
    courses: draft.priced.courses.map((c) => {
      const course = draft.courseById.get(String(c.course).toLowerCase());
      return {
        course: { id: course._id, courseCode: course.courseCode ?? null, name: course.name ?? null },
        creditHours: c.creditHours,
        requestedHours: c.requestedHours,
        isRepeat: c.isRepeat,
        pricePerHour: c.pricePerHour,
        subtotal: c.subtotal,
      };
    }),
    totalHours: draft.priced.totalHours,
    totalCost: draft.priced.totalCost,
    eligibility: draft.eligibility,
  };
}

// Req 83: POST /api/extra-hours. Saves a Pending request only if every rule passes.
async function createRequest(advisorId, body) {
  const draft = await buildRequestDraft(advisorId, body, { requireHours: true });
  if (!draft.eligibility.passed) {
    throw httpError(400, 'This student is not eligible for these extra hours.', { reasons: draft.eligibility.reasons });
  }

  const created = await ExtraHoursRequest.create({
    student: draft.student._id,
    advisor: advisorId,
    term: draft.term._id,
    ...(draft.graduationPlan ? { graduationPlan: draft.graduationPlan } : {}),
    courses: draft.priced.courses.map(({ course, creditHours, requestedHours, isRepeat, pricePerHour, subtotal }) => ({
      course,
      creditHours,
      requestedHours,
      isRepeat,
      pricePerHour,
      subtotal,
    })),
    totalHours: draft.priced.totalHours,
    totalCost: draft.priced.totalCost,
    eligibility: draft.eligibility,
    decision: 'Pending',
    settlementOption: null,
    settlementStatus: 'NotApplicable',
    history: [
      historyEntry({
        event: 'Submitted',
        decision: 'Pending',
        settlementStatus: 'NotApplicable',
        by: { user: advisorId, role: 'ta' },
      }),
    ],
  });

  await notifications.safeEmit('EXTRA_HOURS_REQUESTED', { studentId: draft.student._id, dedupeKey: String(created._id), details: `${created.totalHours} extra hours.` });
  const saved = await populateRequestRefs(
    ExtraHoursRequest.findById(created._id).populate('student', PUBLIC_STUDENT_FIELDS)
  ).lean();
  await fillCourseAndTerm(saved);
  return {
    message: "Extra-hours request submitted. It is now waiting for the coordinator's decision.",
    request: { ...toRequestView(saved), student: toStudentSummary(saved.student) },
  };
}

// Req 83: GET /api/extra-hours/courses, the courses an advisor can pick from (read-only).
async function listCourses(advisorId, studentId, termId, graduationPlan) {
  const student = await requestStudent(advisorId, studentId);
  if (termId !== undefined && (typeof termId !== 'string' || !OBJECT_ID_PATTERN.test(termId))) throw httpError(400, 'Choose a valid academic term.');
  const term = await findRequestTerm(termId, graduationPlan);
  if (graduationPlan && !OBJECT_ID_PATTERN.test(graduationPlan)) throw httpError(400, 'Choose a valid graduation plan.');
  const { courses, summary, selection, schedule } = graduationPlan
    ? await loadPlanExtraHours(student, advisorId, graduationPlan, term)
    : await loadRequestableCourseContext(student, term);
  return {
    term: toRefSummary(term, ['academicYear', 'season']), summary,
    graduationPlan: graduationPlan || null,
    hasBachelorProject: Boolean(schedule.bachelorProject?.season),
    creditApprovals: selection.allowance.increaseAllowed ? selection.approvals : [],
    selectedCourses: graduationPlan ? courses.map(course => ({ id: String(course._id), creditHours: course.creditHours })) : schedule.courses.map(assignment => {
      const course = selection.offerings.find(offering => String(offering._id) === String(assignment.courseOffering)).course;
      return { id: String(course._id), creditHours: course.creditHours };
    }),
    courses: courses
      .filter((c) => Number.isInteger(c.creditHours) && c.creditHours >= 1)
      .map((c) => ({ id: c._id, courseCode: c.courseCode ?? null, name: c.name ?? null, creditHours: c.creditHours })),
  };
}

// Reqs 83/95: GET /api/extra-hours/submitted, the requests this advisor submitted, with the same
// filters and paging as the coordinator list. The advisor filter is always the advisor themself.
async function listSubmittedRequests(advisorId, query = {}) {
  if (Object.hasOwn(query, 'advisor')) {
    throw httpError(400, "Unknown parameter 'advisor'. This list always shows the requests you submitted.");
  }
  return listRequests(query, { advisor: advisorId });
}

// ---------------------------------------------------------------------------------------------
// Req 96: the advisor withdraws a request before the coordinator decides.
// ---------------------------------------------------------------------------------------------

// Why a request cannot be withdrawn (always a 409). Paid or deferred requests are Approved.
function withdrawConflictMessage(request) {
  switch (request.decision) {
    case 'Approved':
      return 'Approved requests cannot be withdrawn. They use the cancellation or refund flow.';
    case 'Rejected':
      return 'Rejected requests cannot be withdrawn.';
    case 'Withdrawn':
      return 'This request has already been withdrawn.';
    default:
      return 'This request changed while you were withdrawing it. Refresh and try again.';
  }
}

// Req 96: PATCH /api/extra-hours/:id/withdraw. Only the advisor who submitted the request may
// withdraw it, and only while it is Pending. Someone else's request gives the same 404 as a
// missing one. The withdrawn request stays in the database (with its history) and no longer
// counts as the student's open request for the term.
async function withdrawRequest(advisorId, id, body) {
  if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
    throw httpError(400, 'Invalid request id.');
  }
  if (body && typeof body === 'object' && Object.keys(body).length > 0) {
    throw httpError(400, `Unknown field '${Object.keys(body)[0]}'. Withdrawing takes no fields.`);
  }

  const request = await ExtraHoursRequest.findOne({ _id: id, advisor: advisorId }).select('decision').lean();
  if (!request) {
    throw httpError(404, 'Extra-hours request not found.');
  }
  if (request.decision !== 'Pending') {
    throw httpError(409, withdrawConflictMessage(request));
  }

  const now = new Date();
  const entry = historyEntry({
    at: now,
    event: 'Withdrawn',
    decision: 'Withdrawn',
    settlementOption: null,
    settlementStatus: 'NotApplicable',
    by: { user: advisorId, role: 'ta' },
  });

  // One atomic write filtered on Pending, so a coordinator approving at the same moment and the
  // advisor withdrawing cannot both succeed (the loser gets 409).
  const saved = await populateRequestRefs(
    ExtraHoursRequest.findOneAndUpdate(
      { _id: id, advisor: advisorId, decision: 'Pending' },
      { $set: { decision: 'Withdrawn', withdrawnAt: now }, $push: { history: entry } },
      { returnDocument: 'after', runValidators: true }
    ).populate('student', PUBLIC_STUDENT_FIELDS)
  ).lean();
  if (!saved) {
    const current = await ExtraHoursRequest.findOne({ _id: id, advisor: advisorId }).select('decision').lean();
    throw httpError(409, current ? withdrawConflictMessage(current) : 'Extra-hours request not found.');
  }
  await fillCourseAndTerm(saved);

  return {
    message: 'Request withdrawn.',
    request: { ...toRequestView(saved), student: toStudentSummary(saved.student) },
  };
}

module.exports = {
  withdrawRequest,
  previewRequest,
  createRequest,
  listCourses,
  listSubmittedRequests,
  searchRequestsByStudentId,
  listRequests,
  listAdvisors,
  decideRequest,
  listMyRequests,
  getMyRequest,
  getRequestHistory,
  historyEntry,
  chooseSettlement,
};
