// Mirrors server/utils/groupRules.js.
// Group 1 owns tutorials 1-10, group 2 owns 11-20, and so on.
// Slot.groupNumber is the GROUP number for lectures and the
// TUTORIAL number for tutorials and labs.

export const TUTORIALS_PER_GROUP = 10;

// Days a group can take off. Friday is always off.
export const STUDY_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export function groupForTutorial(tutorialNumber) {
  const number = Number(tutorialNumber);
  return Number.isInteger(number) && number >= 1 ? Math.ceil(number / TUTORIALS_PER_GROUP) : null;
}

export function tutorialRange(groupNumber) {
  return {
    from: (groupNumber - 1) * TUTORIALS_PER_GROUP + 1,
    to: groupNumber * TUTORIALS_PER_GROUP,
  };
}

// Mirrors server/utils/termRules.js: odd semesters are taught in Winter, even semesters in Spring.
// The summer rounds take any semester.
export function seasonForSemester(semester) {
  return Number(semester) % 2 === 1 ? 'Winter' : 'Spring';
}

export function semesterFitsSeason(semester, season) {
  return String(season).startsWith('Summer') || seasonForSemester(semester) === season;
}

// "Group 1, tutorial 3"
export function placementLabel(tutorialNumber) {
  const group = groupForTutorial(tutorialNumber);
  return group ? `Group ${group}, tutorial ${tutorialNumber}` : `Group ${tutorialNumber}`;
}

// "G1" for a lecture, "T3" for a tutorial or lab.
export function sessionGroupLabel(session) {
  const isLecture = String(session.type).toLowerCase() === 'lecture';
  return `${isLecture ? 'G' : 'T'}${session.groupNumber}`;
}

// "Group 1" for a lecture, "Tutorial 3" for a tutorial or lab.
export function sessionGroupName(session) {
  const isLecture = String(session.type).toLowerCase() === 'lecture';
  return `${isLecture ? 'Group' : 'Tutorial'} ${session.groupNumber}`;
}
