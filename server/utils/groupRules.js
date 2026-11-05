// ============================================================
// Group / tutorial rules shared by the schedule controllers.
//
//   Group 1 owns tutorials 1-10, group 2 owns 11-20, and so on.
//   Every tutorial in a group shares the group's lectures and days off;
//   tutorials only differ in their tutorial and lab sessions.
//
// Slot.groupNumber means:
//   lecture slot        -> the GROUP number    (e.g. "2")
//   tutorial / lab slot -> the TUTORIAL number (e.g. "14")
// ============================================================

const TUTORIALS_PER_GROUP = 10;

// Days a group can choose as days off. Friday is always off.
const STUDY_DAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
];

// Accepts 3 or "3"; returns the integer, or null if it isn't a positive integer.
function parsePositiveInt(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const number = Number(value.trim());
    return number >= 1 ? number : null;
  }
  return null;
}

function groupForTutorial(tutorialNumber) {
  return Math.ceil(tutorialNumber / TUTORIALS_PER_GROUP);
}

function tutorialRange(groupNumber) {
  return {
    from: (groupNumber - 1) * TUTORIALS_PER_GROUP + 1,
    to: groupNumber * TUTORIALS_PER_GROUP,
  };
}

// How many lecture, tutorial and lab sessions one student attends per week for an
// offering. The course's weekly hours decide it (2 hours = 1 session). A course saved
// without hours falls back to the number of slots that share one group number.
function requiredSessionsOf(offeringSlots, course) {
  const hours = [course?.lectureHours, course?.tutorialHours, course?.labHours].map((value) => Number(value) || 0);
  if (hours.some((value) => value > 0)) {
    return {
      lecture: Math.ceil(hours[0] / 2),
      tutorial: Math.ceil(hours[1] / 2),
      lab: Math.ceil(hours[2] / 2),
    };
  }

  const required = { lecture: 0, tutorial: 0, lab: 0 };
  const counts = new Map();

  for (const slot of offeringSlots || []) {
    const type = String(slot?.type).toLowerCase();
    if (!(type in required)) continue;
    const key = type + ':' + slot.groupNumber;
    counts.set(key, (counts.get(key) || 0) + 1);
    required[type] = Math.max(required[type], counts.get(key));
  }

  return required;
}

function toMinutes(time) {
  const [hours, minutes] = String(time).split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

// Returns the first pair of overlapping slots, or null.
function findOverlap(slots) {
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const first = slots[i];
      const second = slots[j];
      if (
        first.day === second.day &&
        toMinutes(first.startTime) < toMinutes(second.endTime) &&
        toMinutes(second.startTime) < toMinutes(first.endTime)
      ) {
        return [first, second];
      }
    }
  }
  return null;
}

module.exports = {
  TUTORIALS_PER_GROUP,
  STUDY_DAYS,
  parsePositiveInt,
  groupForTutorial,
  tutorialRange,
  toMinutes,
  findOverlap,
  requiredSessionsOf,
};
