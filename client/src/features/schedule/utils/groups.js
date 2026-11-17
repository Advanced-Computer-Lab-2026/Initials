
export const TUTORIALS_PER_GROUP = 10;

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

export function seasonForSemester(semester) {
  return Number(semester) % 2 === 1 ? 'Winter' : 'Spring';
}

export function semesterFitsSeason(semester, season) {
  return String(season).startsWith('Summer') || seasonForSemester(semester) === season;
}

export function placementLabel(tutorialNumber) {
  const group = groupForTutorial(tutorialNumber);
  return group ? `Group ${group}, tutorial ${tutorialNumber}` : `Group ${tutorialNumber}`;
}

export function sessionGroupLabel(session) {
  const isLecture = String(session.type).toLowerCase() === 'lecture';
  return `${isLecture ? 'G' : 'T'}${session.groupNumber}`;
}

export function sessionGroupName(session) {
  const isLecture = String(session.type).toLowerCase() === 'lecture';
  return `${isLecture ? 'Group' : 'Tutorial'} ${session.groupNumber}`;
}
