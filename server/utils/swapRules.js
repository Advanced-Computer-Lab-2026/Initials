// ============================================================
// Rules for whole-schedule swap requests (Reqs 35 and 36).
// Pure functions, so they can be tested without a database.
// ============================================================

const { parsePositiveInt } = require('./groupRules');

// Requests are accepted strictly before the term's schedule swap deadline.
function swapDeadlinePassed(term, now = new Date()) {
  if (!term?.scheduleSwapDeadline) return true;
  return now.getTime() >= new Date(term.scheduleSwapDeadline).getTime();
}

// Accepts ["3", 5, " 7 "]; returns { groups: ["3", "5", "7"] } or { error }.
// Group numbers are tutorial numbers, stored as text like StudentSchedule.studyGroup.
function parseDesiredGroups(value) {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: 'Choose at least one desired group' };
  }

  const groups = new Set();
  for (const item of value) {
    const number = parsePositiveInt(item);
    if (number === null) {
      return { error: 'Desired groups must be whole group numbers' };
    }
    groups.add(String(number));
  }

  return { groups: [...groups].sort((a, b) => Number(a) - Number(b)) };
}

function sameCourseCodes(first, second) {
  const a = new Set(first);
  const b = new Set(second);
  if (a.size !== b.size) return false;
  for (const code of a) {
    if (!b.has(code)) return false;
  }
  return true;
}

// Req 36: a request is visible only when
//   - the viewer's current group is one of the requester's desired groups,
//   - the requester is still in the group they asked to swap out of (and it isn't the viewer's group),
//   - both students have exactly the same registered course-code set.
// Same term and processed schedules are checked by the queries that load both schedules.
function canSeeSwapRequest({ request, requesterGroup, requesterCodes, viewerGroup, viewerCodes }) {
  return (
    request.desiredGroups.includes(viewerGroup) &&
    requesterGroup === request.currentGroup &&
    requesterGroup !== viewerGroup &&
    sameCourseCodes(requesterCodes, viewerCodes)
  );
}

// Req 39: only an Open request can be withdrawn; Completed, Withdrawn and Expired ones cannot.
function canWithdraw(request) {
  return request?.status === 'Open';
}

module.exports = { swapDeadlinePassed, parseDesiredGroups, sameCourseCodes, canSeeSwapRequest, canWithdraw };
