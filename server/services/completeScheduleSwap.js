const mongoose = require('mongoose');
const Student = require('../models/Student');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');
const SwapRequest = require('../models/SwapRequest');
const WorkflowAction = require('../models/WorkflowAction');
const Notification = require('../models/Notification');
const { EVENTS } = require('../utils/notificationEvents');
const { canSeeSwapRequest, sameCourseCodes, swapDeadlinePassed, swapCohortMatches } = require('../utils/swapRules');
const { describeSchedule, SCHEDULE_POPULATE } = require('./swapRequests');

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

function assignmentOf(schedule) {
  return {
    template: schedule.template,
    studyGroup: schedule.studyGroup,
    courses: schedule.courses.map(course => ({
      courseOffering: course.courseOffering._id,
      creditHours: course.creditHours,
      lectureSlots: course.lectureSlots.map(slot => slot._id),
      tutorialSlots: course.tutorialSlots.map(slot => slot._id),
      labSlots: course.labSlots.map(slot => slot._id),
    })),
    totalCreditHours: schedule.totalCreditHours,
  };
}

async function replaceAssignment(schedule, replacement, session) {
  const result = await StudentSchedule.updateOne({
    _id: schedule._id,
    student: schedule.student,
    term: schedule.term,
    status: 'Processed',
    studyGroup: schedule.studyGroup,
    updatedAt: schedule.updatedAt,
  }, {
    $set: replacement,
    $inc: { __v: 1, requestRevision: 1 },
  }, { session, runValidators: true });
  if (result.matchedCount !== 1) reject(409, 'A schedule changed while you were confirming this swap. Refresh Available swaps and review a matching request again.');
}

async function completeScheduleSwap(studentId, requestId, termId) {
  let result;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const request = await SwapRequest.findById(requestId).session(session).lean();
      if (!request) reject(404, 'This swap request is no longer available. Refresh Available swaps and choose another request.');
      if (String(request.term) !== String(termId)) reject(409, 'This request belongs to a different academic term. Select the matching term and open the request again.');
      if (request.status !== 'Open') {
        const messages = {
          Completed: 'Another student has already completed this swap. Choose another request from Available swaps.',
          Withdrawn: 'This request was withdrawn and can no longer be accepted. Choose another request from Available swaps.',
          Expired: 'This request has expired and can no longer be accepted. You can view your past swaps in My requests.',
        };
        reject(409, messages[request.status] || 'This swap request is no longer available. Refresh Available swaps and choose another request.');
      }
      if (String(request.student) === String(studentId)) reject(409, 'You cannot accept your own request. View or withdraw it in My requests, or choose a request from another student.');

      const term = await Term.findById(termId).session(session).lean();
      if (swapDeadlinePassed(term)) {
        if (!term?.scheduleSwapDeadline || !Number.isFinite(new Date(term.scheduleSwapDeadline).getTime())) {
          reject(409, 'Swaps are unavailable because this term has no valid swap deadline. Contact your coordinator to check the term dates.');
        }
        reject(409, 'The swap deadline for this term has passed. You can no longer confirm swaps for this term.');
      }

      // Serialize changes to either participant, including their student type and major.
      const students = [];
      const participantIds = [String(studentId), String(request.student)].sort();
      for (const id of participantIds) {
        const student = await Student.findOneAndUpdate(
          { _id: id, studentType: 'Normal', isActive: true },
          { $inc: { __v: 1 } },
          { session, returnDocument: 'after', timestamps: false }
        ).lean();
        if (!student) reject(403, String(id) === String(studentId)
          ? 'Your account is not eligible to complete this swap. Only active Normal students can exchange schedules.'
          : 'This request is no longer available because the other account is not eligible for schedule swaps. Choose another available request.');
        students.push(student);
      }
      const viewer = students.find(student => String(student._id) === String(studentId));
      const requester = students.find(student => String(student._id) === String(request.student));
      if (!swapCohortMatches(request, requester, viewer)) {
        reject(409, 'This request no longer matches your major and semester. Refresh Available swaps to find a matching request.');
      }

      const mine = await StudentSchedule.findOne({
        student: studentId, term: termId, status: 'Processed',
      }).session(session).populate(SCHEDULE_POPULATE);
      const theirs = await StudentSchedule.findOne({
        _id: request.schedule, student: request.student, term: termId, status: 'Processed',
      }).session(session).populate(SCHEDULE_POPULATE);
      const myDescription = describeSchedule(mine);
      const theirDescription = describeSchedule(theirs);
      if (!myDescription || !mine.template || mine.scheduleType === 'Advising') {
        reject(409, 'Your schedule is not ready for a swap. Ask your coordinator to check that it is complete and processed for this term.');
      }
      if (!theirDescription || !theirs.template || theirs.scheduleType === 'Advising') {
        reject(409, 'This request is unavailable because the other schedule is incomplete or no longer processed. Choose another available request.');
      }
      if (!canSeeSwapRequest({
        request,
        requesterGroup: theirDescription.studyGroup,
        requesterCodes: theirDescription.courseCodes,
        viewerGroup: myDescription.studyGroup,
        viewerCodes: myDescription.courseCodes,
      }) || !sameCourseCodes(request.courseCodes, theirDescription.courseCodes)) {
        let message = 'Your registered courses and the courses in this request no longer match. Choose a swap with exactly the same courses as your schedule.';
        if (theirDescription.studyGroup !== request.currentGroup) {
          message = 'The other student has moved to a different tutorial since submitting this request. Refresh Available swaps and choose another request.';
        } else if (!request.desiredGroups.includes(myDescription.studyGroup)) {
          message = 'Your current tutorial is not one of the tutorials requested for this swap. Choose a request that includes your tutorial.';
        } else if (theirDescription.studyGroup === myDescription.studyGroup) {
          message = 'You are already in the same tutorial as this request. Choose a request for a different tutorial.';
        }
        reject(409, message);
      }

      // Lock the deadline document as well as checking it immediately before writing.
      // Concurrent deadline edits force a transaction retry with the new dates.
      const now = new Date();
      const termLock = await Term.updateOne({
        _id: termId, scheduleSwapDeadline: { $gt: now },
      }, { $inc: { __v: 1 } }, { session, timestamps: false });
      if (termLock.matchedCount !== 1) reject(409, 'The swap deadline was reached or changed while you were confirming. Refresh Available swaps to check whether swaps are still open.');

      const completed = await SwapRequest.updateOne({
        _id: requestId, status: 'Open',
      }, { $set: {
        status: 'Completed', statusChangedAt: now,
        completedBy: studentId, completedGroup: mine.studyGroup,
      } }, { session });
      if (completed.matchedCount !== 1) reject(409, 'This request became unavailable while you were confirming. Refresh Available swaps and choose another request.');

      // Every seat lost by one participant is taken by the other. Slot counts stay
      // unchanged, including full slots and lectures shared by both tutorials.
      await replaceAssignment(mine, assignmentOf(theirs), session);
      await replaceAssignment(theirs, assignmentOf(mine), session);

      // An existing request by the accepting student describes their old schedule.
      const withdrawn = await SwapRequest.findOneAndUpdate({
        student: studentId, term: termId, status: 'Open',
      }, { $set: { status: 'Withdrawn', statusChangedAt: now } }, { session });
      const performedBy = { name: viewer.fullName, role: 'student' };
      if (withdrawn) {
        await WorkflowAction.create([{
          student: studentId, term: termId, action: 'SWAP_WITHDRAWN', completedAt: now, performedBy,
        }], { session });
      }
      await WorkflowAction.create([viewer, requester].map(student => ({
        student: student._id, term: termId, action: 'SWAP_COMPLETED', completedAt: now, performedBy,
      })), { session, ordered: true });

      const event = EVENTS.SWAP_COMPLETED;
      await Notification.create([viewer, requester].map(student => ({
        recipient: student._id, type: 'SWAP_COMPLETED', title: event.title,
        message: event.message({}), link: event.link,
        dedupeKey: `SWAP_COMPLETED:${requestId}`,
      })), { session, ordered: true });
      result = {
        message: `Swap completed. Your schedule is now assigned to tutorial ${theirs.studyGroup}.`,
        swapRequest: { id: request._id, status: 'Completed', statusChangedAt: now },
        previousGroup: mine.studyGroup,
        currentGroup: theirs.studyGroup,
        term: { id: term._id, name: `${term.season} ${term.academicYear}` },
        ownRequestWithdrawn: Boolean(withdrawn),
      };
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } finally {
    await session.endSession();
  }
  return result;
}

module.exports = { completeScheduleSwap };
