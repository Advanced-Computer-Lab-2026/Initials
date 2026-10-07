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

export const TUTORIALS_PER_GROUP = 10;

// Days a group can choose as days off. Friday is always off.
export const STUDY_DAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
];

// Accepts 3 or "3"; returns the integer, or null if it isn't a positive integer.
export function parsePositiveInt(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const number = Number(value.trim());
    return number >= 1 ? number : null;
  }
  return null;
}

export function groupForTutorial(tutorialNumber) {
  return Math.ceil(tutorialNumber / TUTORIALS_PER_GROUP);
}

export function tutorialRange(groupNumber) {
  return {
    from: (groupNumber - 1) * TUTORIALS_PER_GROUP + 1,
    to: groupNumber * TUTORIALS_PER_GROUP,
  };
}

export function toMinutes(time) {
  const [hours, minutes] = String(time).split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

// Returns the first pair of overlapping slots, or null.
export function findOverlap(slots) {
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
