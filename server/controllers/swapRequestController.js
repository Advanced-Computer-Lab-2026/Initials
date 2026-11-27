const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const Term = require('../models/Term');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const StudentSchedule = require('../models/StudentSchedule');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const { normalBachelorPlan } = require('../services/normalBachelorPlan');
const { completeScheduleSwap } = require('../services/completeScheduleSwap');
const { parseDesiredGroups, swapDeadlinePassed, canSeeSwapRequest, canWithdraw, sameCourseCodes, swapCohortMatches } = require('../utils/swapRules');
const {
  termName,
  termSummary,
  loadProcessedSchedule,
  loadProcessedSchedulesById,
  describeSchedule,
  findEligibleGroups,
  expireOverdueRequests,
} = require('../services/swapRequests');

function validId(value) {
  return typeof value === 'string' && mongoose.isObjectIdOrHexString(value);
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendError(res, error, fallback, unexpectedMessage) {
  if ([400, 403, 404, 409].includes(error.status)) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error(`${fallback}:`, error.name, error.message);
  return res.status(500).json({ message: unexpectedMessage || `${fallback}. Try again.` });
}

async function completeSwapRequest(req, res) {
  try {
    await loadNormalStudent(req);
    if (!validId(req.params.id)) throw new RequestError(404, 'This swap request is no longer available. Refresh Available swaps and choose another request.');
    if (!validId(req.body?.termId)) throw new RequestError(400, 'Choose an academic term before confirming this swap.');
    const result = await completeScheduleSwap(req.user._id, req.params.id, req.body.termId);
    return res.status(200).json(result);
  } catch (error) {
    return sendError(res, error, 'Could not complete the swap', 'We could not confirm whether the swap completed. Check My schedule and My requests before trying again.');
  }
}

// Every swap request action is for the signed-in Normal student.
async function loadNormalStudent(req, session) {
  const student = await Student.findById(req.user._id, null, { session }).select('fullName studentType major currentSemester bachelorSemester');
  if (!student) {
    throw new RequestError(404, 'Student not found');
  }
  if (student.studentType !== 'Normal') {
    throw new RequestError(403, 'Only Normal students can use whole-schedule swap requests');
  }
  return student;
}

// The signed-in Normal student and the term they picked.
async function loadContext(req, termId, session) {
  if (!validId(termId)) {
    throw new RequestError(400, 'Provide a valid termId');
  }

  const student = await loadNormalStudent(req, session);

  const term = await Term.findById(termId, null, { session }).select('season academicYear scheduleSwapDeadline').lean();
  if (!term) {
    throw new RequestError(404, 'Term not found');
  }

  return { student, term };
}

// The student's processed schedule in the term, described for display.
async function loadOwnSchedule(student, term, session) {
  const schedule = await loadProcessedSchedule(student._id, term._id, session);
  if (!schedule) {
    throw new RequestError(404, `You have no processed schedule in ${termName(term)}`);
  }

  const described = describeSchedule(schedule);
  if (!described || !schedule.template || schedule.scheduleType === 'Advising') {
    throw new RequestError(409, 'Your saved schedule has missing or inconsistent course data');
  }
  return { schedule, described };
}

function requestSummary(request, term) {
  return {
    id: request._id,
    term: { id: term._id, name: termName(term) },
    currentGroup: request.currentGroup,
    desiredGroups: request.desiredGroups,
    status: request.status,
    submittedAt: request.createdAt,
  };
}

// ============================================================
// GET /api/swap-requests/mine?termId=
// Everything the Req 35 form needs: the student's current group and complete schedule
// (read-only, from the processed record), the groups they may choose, the deadline,
// and their active request if they already have one.
// ============================================================
async function getMySwapRequest(req, res) {
  try {
    const { student, term } = await loadContext(req, req.query.termId);
    await expireOverdueRequests(student._id);

    const { described } = await loadOwnSchedule(student, term);

    const [eligibleGroups, active] = await Promise.all([
      findEligibleGroups({
        termId: term._id,
        major: student.major,
        semester: normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester,
        currentGroup: described.studyGroup,
        courseCodes: described.courseCodes,
      }),
      SwapRequest.findOne({ student: student._id, status: 'Open' }).populate('term', 'season academicYear').lean(),
    ]);

    return res.status(200).json({
      term: termSummary(term),
      currentGroup: described.studyGroup,
      courseCodes: described.courseCodes,
      currentSchedule: { sessions: described.sessions, daysOff: described.daysOff },
      eligibleGroups,
      activeRequest: active ? requestSummary(active, active.term) : null,
    });
  } catch (error) {
    return sendError(res, error, 'Could not load your swap request');
  }
}

// ============================================================
// Req 35: POST /api/swap-requests   { termId, desiredGroups: ["3", "5"] }
// Submits a whole-schedule swap request before the term's swap deadline.
// The current group and schedule always come from the processed record; anything
// else in the body is ignored. A student may have only one active request.
// ============================================================
async function createSwapRequest(req, res) {
  try {
    const { termId, desiredGroups } = req.body || {};
    const { student, term } = await loadContext(req, termId);
    if (swapDeadlinePassed(term)) {
      throw new RequestError(409, 'The swap deadline has passed. Requests are closed for this term.');
    }
    const parsed = parseDesiredGroups(desiredGroups);
    if (parsed.error) throw new RequestError(400, parsed.error);

    await expireOverdueRequests(student._id);
    if (await SwapRequest.exists({ student: student._id, status: 'Open' })) {
      throw new RequestError(409, 'You already have an active swap request. You can only have one at a time.');
    }

    let created;
    let selectedTerm;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const { student, term } = await loadContext(req, termId, session);
        selectedTerm = term;
        const semester = normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester;
        if (swapDeadlinePassed(term)) {
          throw new RequestError(409, 'The swap deadline has passed. Requests are closed for this term.');
        }
        const { schedule, described } = await loadOwnSchedule(student, term, session);
        if (!schedule.template || schedule.scheduleType === 'Advising') {
          throw new RequestError(409, 'A processed standard schedule is required to request a swap.');
        }
        const eligible = await findEligibleGroups({
          termId: term._id, major: student.major, semester,
          currentGroup: described.studyGroup, courseCodes: described.courseCodes, session,
        });
        const eligibleNumbers = new Set(eligible.map(group => group.studyGroup));
        if (parsed.groups.some(group => !eligibleNumbers.has(group))) {
          throw new RequestError(400, 'Choose only from the eligible tutorials shown for this term and your registered subjects.');
        }

        const studentLock = await Student.updateOne({
          _id: student._id, studentType: 'Normal', isActive: true,
        }, { $inc: { __v: 1 } }, { session, timestamps: false });
        if (studentLock.matchedCount !== 1) throw new RequestError(403, 'Only active Normal students can request a swap.');
        const templateLock = await ScheduleTemplate.updateMany({
          term: term._id, major: student.major, semester, isPublished: true, studyGroup: { $in: parsed.groups },
        }, { $inc: { __v: 1 } }, { session, timestamps: false });
        if (templateLock.matchedCount !== parsed.groups.length) {
          throw new RequestError(409, 'An eligible tutorial changed. Refresh the form and choose again.');
        }
        const unchanged = await StudentSchedule.updateOne({
          _id: schedule._id, student: student._id, term: term._id,
          status: 'Processed', studyGroup: described.studyGroup, updatedAt: schedule.updatedAt,
        }, { $inc: { __v: 1 } }, { session, timestamps: false });
        if (unchanged.matchedCount !== 1) throw new RequestError(409, 'Your schedule changed. Refresh the request form.');

        const termLock = await Term.updateOne({
          _id: term._id, scheduleSwapDeadline: { $gt: new Date() },
        }, { $inc: { __v: 1 } }, { session, timestamps: false });
        if (termLock.matchedCount !== 1) throw new RequestError(409, 'The swap deadline has passed.');
        [created] = await SwapRequest.create([{
          student: student._id, term: term._id, schedule: schedule._id,
          major: student.major, semester, currentGroup: described.studyGroup,
          courseCodes: described.courseCodes, desiredGroups: parsed.groups,
        }], { session });
        await WorkflowAction.create([{
          student: student._id, term: term._id, action: 'SWAP_REQUESTED', completedAt: created.createdAt,
          performedBy: { name: student.fullName, role: 'student' },
        }], { session });
      });
    } catch (error) {
      if (error.code === 11000) {
        throw new RequestError(409, 'You already have an active swap request. You can only have one at a time.');
      }
      throw error;
    } finally {
      await session.endSession();
    }

    await notifications.safeEmit('SWAP_OPENED', { studentId: student._id, dedupeKey: String(created._id) });
    return res.status(201).json({
      message: 'Swap request submitted',
      swapRequest: requestSummary(created, selectedTerm),
    });
  } catch (error) {
    return sendError(res, error, 'Could not submit the swap request');
  }
}

// ============================================================
// Req 36: GET /api/swap-requests/open?termId=
// Open whole-schedule swap requests the signed-in student could complete.
// See canSeeSwapRequest for the visibility rule. The requester's identity is never sent.
// ============================================================
async function listOpenSwapRequests(req, res) {
  try {
    const { student, term } = await loadContext(req, req.query.termId);
    const { described: mine } = await loadOwnSchedule(student, term);

    const base = { term: termSummary(term), myGroup: mine.studyGroup };

    if (swapDeadlinePassed(term)) {
      return res.status(200).json({ ...base, requests: [] });
    }

    const candidates = await SwapRequest.find({
      term: term._id,
      status: 'Open',
      major: student.major,
      desiredGroups: mine.studyGroup,
      student: { $ne: student._id },
    })
      .select('student schedule courseCodes currentGroup desiredGroups major semester')
      .populate('student', 'studentType isActive major currentSemester bachelorSemester')
      .lean();

    const schedules = await loadProcessedSchedulesById(candidates.map((request) => request.schedule), term._id);
    const scheduleById = new Map(schedules.map((schedule) => [String(schedule._id), schedule]));

    const requests = [];
    for (const request of candidates) {
      const owner = request.student;
      const schedule = scheduleById.get(String(request.schedule));
      if (!owner || owner.studentType !== 'Normal' || !owner.isActive || !schedule?.template ||
          String(schedule.student) !== String(owner._id) || !swapCohortMatches(request, owner, student)) continue;
      const requester = describeSchedule(schedule);
      if (!requester || !sameCourseCodes(request.courseCodes, requester.courseCodes)) continue;

      const visible = canSeeSwapRequest({
        request,
        requesterGroup: requester.studyGroup,
        requesterCodes: requester.courseCodes,
        viewerGroup: mine.studyGroup,
        viewerCodes: mine.courseCodes,
      });
      if (!visible) continue;

      // Only the group, schedule and desired groups: nothing that identifies the requester.
      requests.push({
        id: request._id,
        currentGroup: requester.studyGroup,
        desiredGroups: request.desiredGroups,
        sessions: requester.sessions,
        daysOff: requester.daysOff,
      });
    }

    requests.sort((a, b) => a.currentGroup.localeCompare(b.currentGroup, undefined, { numeric: true }));

    return res.status(200).json({ ...base, requests });
  } catch (error) {
    return sendError(res, error, 'Could not load open swap requests');
  }
}

// ============================================================
// Req 38: GET /api/swap-requests/history
// Every whole-schedule swap request the student submitted, and every one they completed
// for someone else, across all terms, newest first, with group details and status.
// A request someone else submitted stays anonymous.
// ============================================================
async function listMySwapRequests(req, res) {
  try {
    const student = await loadNormalStudent(req);
    await expireOverdueRequests(student._id);

    const requests = await SwapRequest.find({
      $or: [{ student: student._id }, { completedBy: student._id }],
    })
      .populate('term', 'season academicYear')
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    return res.status(200).json({
      requests: requests.map((request) => {
        const submitted = String(request.student) === String(student._id);
        return {
          id: request._id,
          // "submitted": the student asked for this swap. "completed": they completed someone else's.
          role: submitted ? 'submitted' : 'completed',
          term: request.term ? { id: request.term._id, name: termName(request.term) } : null,
          currentGroup: request.currentGroup,
          desiredGroups: request.desiredGroups,
          completedGroup: request.completedGroup ?? null,
          status: request.status,
          submittedAt: request.createdAt,
          statusChangedAt: request.statusChangedAt ?? null,
          canWithdraw: submitted && canWithdraw(request),
        };
      }),
    });
  } catch (error) {
    return sendError(res, error, 'Could not load your swap requests');
  }
}

// ============================================================
// Req 39: POST /api/swap-requests/:id/withdraw
// Withdraws the student's own Open request. A Completed, Withdrawn or Expired
// request cannot be withdrawn.
// ============================================================
async function withdrawSwapRequest(req, res) {
  try {
    const { id } = req.params;
    const student = await loadNormalStudent(req);
    if (!validId(id)) {
      throw new RequestError(404, 'Swap request not found');
    }

    // An Open request whose deadline has passed is Expired, not withdrawable.
    await expireOverdueRequests(student._id);

    let withdrawn = null;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        // Matching on status: 'Open' makes the check and the change one step,
        // so a request completed at the same moment can't also be withdrawn.
        withdrawn = await SwapRequest.findOneAndUpdate(
          { _id: id, student: student._id, status: 'Open' },
          { status: 'Withdrawn', statusChangedAt: new Date() },
          { returnDocument: 'after', session }
        );
        if (!withdrawn) return;

        await WorkflowAction.create(
          [{
            student: student._id,
            term: withdrawn.term,
            action: 'SWAP_WITHDRAWN',
            completedAt: withdrawn.statusChangedAt,
            performedBy: { name: student.fullName, role: 'student' },
          }],
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    if (!withdrawn) {
      // Only the student's own requests are looked up, so someone else's is "not found".
      const existing = await SwapRequest.findOne({ _id: id, student: student._id }).select('status').lean();
      if (!existing) {
        throw new RequestError(404, 'Swap request not found');
      }
      throw new RequestError(
        409,
        `This request is ${existing.status.toLowerCase()}, so it can't be withdrawn. Only open requests can be withdrawn.`
      );
    }

    return res.status(200).json({
      message: 'Swap request withdrawn',
      swapRequest: { id: withdrawn._id, status: withdrawn.status, statusChangedAt: withdrawn.statusChangedAt },
    });
  } catch (error) {
    return sendError(res, error, 'Could not withdraw the swap request');
  }
}

module.exports = {
  completeSwapRequest,
  getMySwapRequest,
  createSwapRequest,
  listOpenSwapRequests,
  listMySwapRequests,
  withdrawSwapRequest,
};
