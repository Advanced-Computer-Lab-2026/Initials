const AdvisorAssignment = require('../models/AdvisorAssignment');
// Registers the Student model that the history rows populate.
require('../models/Student');

const sameId = (a, b) => String(a || '') === String(b || '');

// The only place a student's advisor changes: it updates Student.advisor and the
// history together. Pass advisorId = null to remove the advisor.
// Returns false when the student already has this advisor and nothing was written.
async function setStudentAdvisor(student, advisorId, session = null) {
  const open = await AdvisorAssignment.findOne({ student: student._id, unassignedAt: null }).session(session);
  const unchanged = sameId(student.advisor, advisorId);
  if (unchanged && sameId(open?.advisor, advisorId)) return false;

  const now = new Date();
  if (open) {
    open.unassignedAt = now;
    await open.save({ session });
  } else if (student.advisor && !unchanged) {
    // An advisor set before history was recorded has no row; keep them with an unknown start.
    await AdvisorAssignment.create([{ student: student._id, advisor: student.advisor, assignedAt: null, unassignedAt: now }], { session });
  }
  if (advisorId) {
    await AdvisorAssignment.create([{ student: student._id, advisor: advisorId, assignedAt: now }], { session });
  }

  student.advisor = advisorId || null;
  await student.save({ session });
  return true;
}

// Every student this advisor has advised, current ones first, then newest first.
async function getAdvisorHistory(advisorId) {
  const rows = await AdvisorAssignment.find({ advisor: advisorId })
    .populate('student', 'fullName email studentId')
    .sort({ assignedAt: -1 })
    .lean();
  return rows
    .map((row) => ({
      id: row._id,
      student: row.student ? { studentId: row.student.studentId, fullName: row.student.fullName, email: row.student.email } : null,
      assignedAt: row.assignedAt,
      unassignedAt: row.unassignedAt,
      isCurrent: !row.unassignedAt,
    }))
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
}

module.exports = { setStudentAdvisor, getAdvisorHistory };
