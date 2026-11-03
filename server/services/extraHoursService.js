// Database work for Extra Credit Hours. The rules themselves live in extraHoursRules.js.

const mongoose = require('mongoose');
const Student = require('../models/Student');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');

// Same format as Student.studentId (see models/Student.js): 2 digits, a dash, 4 or 5 digits.
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;

// Only these user fields are ever sent back, so passwords and reset codes can never leak.
const PUBLIC_USER_FIELDS = 'fullName email';

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function toUserSummary(user) {
  if (!user) return null;
  return { id: user._id, fullName: user.fullName, email: user.email };
}

// A populated ref is an object with fields; an unpopulated one is just the id.
function toRefSummary(ref, fields) {
  if (!ref) return null;
  if (!ref._id) return { id: ref };
  const summary = { id: ref._id };
  for (const field of fields) summary[field] = ref[field];
  return summary;
}

function toRequestView(request) {
  return {
    id: request._id,
    advisor: toUserSummary(request.advisor),
    term: toRefSummary(request.term, ['academicYear', 'season']),
    courses: request.courses.map((c) => ({
      course: toRefSummary(c.course, ['courseCode', 'name']),
      creditHours: c.creditHours,
      isRepeat: c.isRepeat,
      pricePerHour: c.pricePerHour,
      subtotal: c.subtotal,
    })),
    totalHours: request.totalHours,
    totalCost: request.totalCost,
    eligibility: request.eligibility ?? null,
    decision: request.decision,
    decisionNote: request.decisionNote ?? null,
    decidedBy: toUserSummary(request.decidedBy),
    decidedAt: request.decidedAt ?? null,
    withdrawnAt: request.withdrawnAt ?? null,
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
    settledAt: request.settledAt ?? null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

// Req 85: every extra-hours request of one student, found by their student ID, newest first.
async function searchRequestsByStudentId(rawStudentId) {
  const studentId = typeof rawStudentId === 'string' ? rawStudentId.trim() : '';
  if (!studentId) {
    throw httpError(400, 'Enter a student ID, for example 64-12345.');
  }
  if (!STUDENT_ID_PATTERN.test(studentId)) {
    throw httpError(400, 'Student ID must look like 64-12345.');
  }

  const student = await Student.findOne({ studentId })
    .select('studentId fullName email studentType currentSemester')
    .lean();
  if (!student) {
    throw httpError(404, 'No student found with this ID.');
  }

  let query = ExtraHoursRequest.find({ student: student._id })
    .sort({ createdAt: -1 })
    .populate('advisor', PUBLIC_USER_FIELDS)
    .populate('decidedBy', PUBLIC_USER_FIELDS);

  // Course and Term are teammates' models that are not on every branch yet.
  // Populate them only when they are loaded; otherwise the ids are returned.
  const loadedModels = mongoose.modelNames();
  if (loadedModels.includes('Course')) query = query.populate('courses.course', 'courseCode name');
  if (loadedModels.includes('Term')) query = query.populate('term', 'academicYear season');

  const requests = await query.lean();

  return {
    student: {
      id: student._id,
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      studentType: student.studentType,
      currentSemester: student.currentSemester,
    },
    requests: requests.map(toRequestView),
  };
}

module.exports = { searchRequestsByStudentId };
