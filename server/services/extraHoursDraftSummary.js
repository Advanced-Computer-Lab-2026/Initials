const { approvedHoursFor } = require('./mandatorySelectionService');

function summarizeDraft(selection, schedule, requestedCourses = []) {
  if (!schedule) throw Object.assign(new Error('No saved schedule was found for this term. Choose another draft or save a schedule first.'), { statusCode: 409 });
  const courses = (schedule.courses || []).map(assignment => selection.offerings.find(offering => String(offering._id) === String(assignment.courseOffering))?.course);
  if (courses.some(course => !course || !Number.isInteger(course.creditHours) || course.creditHours < 1)) {
    throw Object.assign(new Error('A saved draft course has missing or invalid credit hours. Correct it before requesting extra hours.'), { statusCode: 409 });
  }
  const selectedHours = courses.reduce((total, course) => total + course.creditHours, 0);
  const selectedIds = new Set(courses.map(course => String(course._id)));
  const projectedCourses = [...courses, ...requestedCourses.filter(course => !selectedIds.has(String(course._id)))];
  const projectedHours = projectedCourses.reduce((total, course) => total + course.creditHours, 0);
  const standardAllowance = selection.allowance.allowedHours;
  if (standardAllowance == null) throw Object.assign(new Error('A valid GPA and semester are required to calculate extra hours.'), { statusCode: 409 });
  const extraHoursNeeded = schedule.bachelorProject?.season ? projectedHours : Math.max(0, projectedHours - standardAllowance);
  const currentExtraHours = Math.min(extraHoursNeeded, approvedHoursFor(projectedCourses, selection.approvals || []));
  return { selectedHours, projectedHours, standardAllowance, extraHoursNeeded, currentExtraHours, requestedHours: Math.max(0, extraHoursNeeded - currentExtraHours) };
}

module.exports = { summarizeDraft };
