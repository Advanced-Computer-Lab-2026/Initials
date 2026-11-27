const planning = require('./graduationPlanRules');
const CourseOffering = require('../models/CourseOffering');
const GraduationPlan = require('../models/GraduationPlan');
const ExitExamRequest = require('../models/ExitExamRequest');
const { approvedHoursFor } = require('./mandatorySelectionService');

function placementOptions(ctx, course, offerings, planTerms = []) {
  return ctx.nextTerms.filter(term => {
    if (!(course.offeringSeason || []).includes(term.season)) return false;
    if (!offerings.some(offering => offering.isPublished && String(offering.term) === String(term._id))) return false;
    const prerequisitesReady = (course.prerequisites || []).every(id => {
      if (ctx.completed.has(String(id)) || ctx.current.has(String(id))) return true;
      return planTerms.some(entry => entry.courses.some(value => String(value) === String(id)) &&
        new Date(ctx.nextTerms.find(item => String(item._id) === String(entry.term))?.termStart) < new Date(term.termStart));
    });
    if (!prerequisitesReady) return false;
    const entry = planTerms.find(row => String(row.term) === String(term._id));
    const courses = [...(entry?.courses || []).filter(id => String(id) !== String(course._id)).map(id => ctx.courses.get(String(id))).filter(Boolean), course];
    const hours = courses.reduce((sum, row) => sum + row.creditHours, 0);
    const extra = ctx.student.gpa >= 3.7 ? 0 : approvedHoursFor(courses, (ctx.creditApprovals || []).filter(approval => String(approval.term) === String(term._id)));
    return hours <= Math.min(34, ctx.creditLimit + extra);
  });
}

async function getExitExamEligibility(student, advisorId, excludeRequestId) {
  const ctx = await planning.loadPlanningContext(student);
  const result = { eligible: false, course: null, reason: '', availableTerms: [], existingRequest: null };
  if (ctx.failedRemaining.size !== 1) return { ...result, reason: `An exit exam requires exactly one remaining failed course. This student has ${ctx.failedRemaining.size}.` };
  const course = ctx.courses.get([...ctx.failedRemaining][0]);
  if (!course) return { ...result, reason: 'The failed course is already completed, currently registered, or no longer required.' };
  result.course = { id: course._id, courseCode: course.courseCode, name: course.name };
  const [offerings, plan, existing] = await Promise.all([
    CourseOffering.find({ course: course._id, term: { $in: ctx.nextTerms.map(term => term._id) }, isPublished: true }).lean(),
    GraduationPlan.findOne({ student: student._id, advisor: advisorId, status: { $in: ['Draft', 'Rejected'] } }).sort({ updatedAt: -1 }).lean(),
    ExitExamRequest.findOne({ student: student._id, course: course._id, status: { $in: ['Pending', 'Approved'] }, ...(excludeRequestId ? { _id: { $ne: excludeRequestId } } : {}) }).lean(),
  ]);
  if (existing) return { ...result, existingRequest: { id: existing._id, status: existing.status }, reason: existing.status === 'Approved' ? 'An exit exam is already approved for this course.' : 'An exit-exam request is already waiting for the coordinator.' };
  const availableTerms = placementOptions(ctx, course, offerings, plan?.terms);
  if (availableTerms.length) return { ...result, availableTerms: availableTerms.map(term => ({ id: term._id, season: term.season, academicYear: term.academicYear })), reason: 'This course has a valid placement in the next terms. Assign it to the graduation plan instead.' };
  return { ...result, eligible: true, reason: 'The remaining failed course has no valid placement in the next Winter, Spring or Summer terms.' };
}

module.exports = { getExitExamEligibility, placementOptions };
