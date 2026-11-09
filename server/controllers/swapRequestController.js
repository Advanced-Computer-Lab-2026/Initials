const mongoose = require('mongoose');
const Student = require('../models/Student');
const Term = require('../models/Term');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const { parseDesiredGroups, swapDeadlinePassed, canSeeSwapRequest, canWithdraw } = require('../utils/swapRules');
const {
  termName,
  termSummary,
  loadProcessedSchedule,
  loadProcessedSchedulesById,
  describeSchedule,
  findEligibleGroups,
  expireOverdueRequests,
} = require('../services/swapRequests');

const deadlineFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });

function validId(value) {
  return typeof value === 'string' && mongoose.isObjectIdOrHexString(value);
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendError(res, error, fallback) {
  if (error instanceof RequestError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error(`${fallback}:`, error.name, error.message);
  return res.status(500).json({ message: `${fallback}. Try again.` });
}

// Every swap request action is for the signed-in Normal student.
async function loadNormalStudent(req) {
  const student = await Student.findById(req.user._id).select('fullName studentType major currentSemester');
  if (!student) {
    throw new RequestError(404, 'Student not found');
  }
  if (student.studentType !== 'Normal') {
    throw new RequestError(403, 'Only Normal students can use whole-schedule swap requests');
  }
  return student;
}

// The signed-in Normal student and the term they picked.
async function loadContext(req, termId) {
  if (!validId(termId)) {
    throw new RequestError(400, 'Provide a valid termId');
  }

  const student = await loadNormalStudent(req);

  const term = await Term.findById(termId).select('season academicYear scheduleSwapDeadline').lean();
  if (!term) {
    throw new RequestError(404, 'Term not found');
  }

  return { student, term };
}

// The student's processed schedule in the term, described for display.
async function loadOwnSchedule(student, term) {
  const schedule = await loadProcessedSchedule(student._id, term._id);
  if (!schedule) {
    throw new RequestError(404, `You have no processed schedule in ${termName(term)}`);
  }

  const described = describeSchedule(schedule);
  if (!described) {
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
        semester: student.currentSemester,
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
      throw new RequestError(
        409,
        `The swap request deadline for ${termName(term)} passed on ${deadlineFormat.format(new Date(term.scheduleSwapDeadline))}`
      );
    }

    const parsed = parseDesiredGroups(desiredGroups);
    if (parsed.error) {
      throw new RequestError(400, parsed.error);
    }

    await expireOverdueRequests(student._id);
    if (await SwapRequest.exists({ student: student._id, status: 'Open' })) {
      throw new RequestError(409, 'You already have an active swap request. You can only have one at a time.');
    }

    const { schedule, described } = await loadOwnSchedule(student, term);

    const eligible = await findEligibleGroups({
      termId: term._id,
      major: student.major,
      semester: student.currentSemester,
      currentGroup: described.studyGroup,
      courseCodes: described.courseCodes,
    });
    const eligibleNumbers = new Set(eligible.map((group) => group.studyGroup));
    const notEligible = parsed.groups.filter((group) => !eligibleNumbers.has(group));

    if (notEligible.length > 0) {
      throw new RequestError(
        400,
        `You can't request group ${notEligible.join(', ')}. Choose from the eligible groups: ${[...eligibleNumbers].join(', ') || 'none'}.`
      );
    }

    let created;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        [created] = await SwapRequest.create(
          [{
            student: student._id,
            term: term._id,
            schedule: schedule._id,
            major: student.major,
            semester: student.currentSemester,
            currentGroup: described.studyGroup,
            courseCodes: described.courseCodes,
            desiredGroups: parsed.groups,
          }],
          { session }
        );
        await WorkflowAction.create(
          [{
            student: student._id,
            action: 'SWAP_REQUESTED',
            completedAt: created.createdAt,
            performedBy: { name: student.fullName, role: 'student' },
          }],
          { session }
        );
      });
    } catch (error) {
      // The unique index on open requests catches two submissions at the same moment.
      if (error.code === 11000) {
        throw new RequestError(409, 'You already have an active swap request. You can only have one at a time.');
      }
      throw error;
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      message: 'Swap request submitted',
      swapRequest: requestSummary(created, term),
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
      semester: student.currentSemester,
      desiredGroups: mine.studyGroup,
      student: { $ne: student._id },
    })
      .select('schedule currentGroup desiredGroups')
      .lean();

    const schedules = await loadProcessedSchedulesById(candidates.map((request) => request.schedule), term._id);
    const scheduleById = new Map(schedules.map((schedule) => [String(schedule._id), schedule]));

    const requests = [];
    for (const request of candidates) {
      // A missing schedule here is no longer processed in this term.
      const requester = describeSchedule(scheduleById.get(String(request.schedule)));
      if (!requester) continue;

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
  getMySwapRequest,
  createSwapRequest,
  listOpenSwapRequests,
  listMySwapRequests,
  withdrawSwapRequest,
};
