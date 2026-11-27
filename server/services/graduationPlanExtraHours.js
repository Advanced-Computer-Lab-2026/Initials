const GraduationPlan = require('../models/GraduationPlan');
const planning = require('./graduationPlanRules');
const approvalsService = require('./advisingApprovals');
const { approvedHoursFor } = require('./mandatorySelectionService');

async function loadPlanExtraHours(student, advisorId, planId, term) {
  const plan = await GraduationPlan.findOne({ _id: planId, student: student._id, advisor: advisorId, status: { $in: ['Draft', 'Rejected'] } }).lean();
  if (!plan) throw Object.assign(new Error('Choose one of your saved graduation-plan drafts for this student.'), { statusCode: 404 });
  const ctx = await planning.loadPlanningContext(student);
  const check = planning.checkPlan(ctx, plan.terms.map(entry => ({ termId: String(entry.term), courseIds: entry.courses.map(String) })), { allowExtraHours: true });
  if (check.errors.length) throw Object.assign(new Error(check.errors.join(' ')), { statusCode: 409 });
  const entry = plan.terms.find(row => String(row.term) === String(term._id));
  if (!entry) throw Object.assign(new Error('This term has no courses in the saved graduation plan.'), { statusCode: 409 });
  const courses = entry.courses.map(id => ctx.courses.get(String(id))).filter(Boolean);
  const selectedHours = courses.reduce((sum, course) => sum + course.creditHours, 0);
  const approvals = await approvalsService.getExtraHoursApprovals(student, term._id);
  const extraHoursNeeded = Math.max(0, selectedHours - ctx.creditLimit);
  const currentExtraHours = Math.min(extraHoursNeeded, approvedHoursFor(courses, approvals));
  return {
    courses, schedule: { courses: [] },
    selection: { approvals, allowance: { increaseAllowed: student.gpa < 3.7 } },
    summary: { selectedHours, projectedHours: selectedHours, standardAllowance: ctx.creditLimit, extraHoursNeeded, currentExtraHours, requestedHours: Math.max(0, extraHoursNeeded - currentExtraHours) },
  };
}

module.exports = { loadPlanExtraHours };
