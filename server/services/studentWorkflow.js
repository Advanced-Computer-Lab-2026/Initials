const WorkflowAction = require('../models/WorkflowAction');
const { STUDENT_TYPES, PENDING_REQUEST_TYPES } = require('../utils/enums');

// Latest completed action per student, keyed by student id.
// Pass studentIds to limit the lookup to those students.
async function getLatestActions(studentIds, termId) {
  const pipeline = [];
  if (studentIds) {
    pipeline.push({ $match: { student: { $in: studentIds } } });
  }
  // Legacy actions have no term. New draft actions must not lock another term's draft.
  if (termId) {
    const mongoose = require('mongoose');
    pipeline.push({ $match: { $or: [{ term: new mongoose.Types.ObjectId(String(termId)) }, { term: null }] } });
  }
  pipeline.push(
    { $sort: { completedAt: -1, _id: -1 } },
    {
      $group: {
        _id: '$student',
        action: { $first: '$action' },
        completedAt: { $first: '$completedAt' },
      },
    }
  );

  const latestActions = await WorkflowAction.aggregate(pipeline);
  return new Map(latestActions.map((a) => [String(a._id), a]));
}

const NO_ADVISOR = 'No advisor';

// Groups the pending-work dashboard three ways: by student type, request type and Advisor.
// `rows` are student rows (as listed on the students page); `requests` come from services/pendingRequests.js.
// Requests whose student no longer exists are dropped. Nothing here reads the database.
function buildPendingWork(rows, requests) {
  const rowById = new Map(rows.map((row) => [String(row.id), row]));
  const countByStudent = new Map();

  const enriched = [];
  for (const request of requests) {
    const row = rowById.get(String(request.student));
    if (!row) continue;
    countByStudent.set(String(row.id), (countByStudent.get(String(row.id)) ?? 0) + 1);
    enriched.push({
      id: request.id,
      requestType: request.requestType,
      summary: request.summary ?? null,
      submittedAt: request.submittedAt ?? null,
      student: {
        id: row.id,
        fullName: row.fullName,
        studentId: row.studentId,
        studentType: row.studentType,
        advisor: row.advisor,
        workflowStatus: row.workflowStatus,
        blockingStep: row.blockingStep,
      },
    });
  }

  const students = rows.map((row) => ({ ...row, pendingRequestCount: countByStudent.get(String(row.id)) ?? 0 }));
  const advisorName = (student) => student.advisor?.name ?? NO_ADVISOR;
  const blocked = (student) => Boolean(student.blockingStep);

  // One group per key: its students (or requests) plus the counts shown in the heading.
  const studentGroup = (key, members, memberRequests) => ({
    key,
    students: members,
    blockedCount: members.filter(blocked).length,
    requestCount: memberRequests.length,
  });

  const byStudentType = STUDENT_TYPES.map((type) =>
    studentGroup(type, students.filter((s) => s.studentType === type), enriched.filter((r) => r.student.studentType === type)));

  const advisorNames = [...new Set(students.map(advisorName))]
    .sort((a, b) => (a === NO_ADVISOR) - (b === NO_ADVISOR) || a.localeCompare(b));
  const byAdvisor = advisorNames.map((name) =>
    studentGroup(name, students.filter((s) => advisorName(s) === name), enriched.filter((r) => (r.student.advisor?.name ?? NO_ADVISOR) === name)));

  // Known types always appear, even with no requests yet; a registered type outside the list is added after them.
  const requestTypes = [...new Set([...PENDING_REQUEST_TYPES, ...enriched.map((r) => r.requestType)])];
  const byRequestType = requestTypes.map((type) => {
    const members = enriched.filter((r) => r.requestType === type);
    return { key: type, requests: members, requestCount: members.length };
  });

  return {
    summary: {
      studentCount: students.length,
      blockedCount: students.filter(blocked).length,
      requestCount: enriched.length,
    },
    groups: { studentType: byStudentType, requestType: byRequestType, advisor: byAdvisor },
  };
}

module.exports = { getLatestActions, buildPendingWork };
