const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose');
const ExitExamRequest = require('../models/ExitExamRequest');
const Student = require('../models/Student'); 
const eligibility = require('../services/exitExamEligibility');
const { isAdvisor } = require('../utils/roles');

function assignedAdvisor(student, user) {
  return isAdvisor(user) && String(student.advisor) === String(user._id);
}

// ============================================================
// Req 108: Advisor requests an exit exam
// ============================================================
exports.requestExitExam = async (req, res) => {
try {
    const { studentId } = req.params;
    const { courseId, reason } = req.body || {};

    // 1. Validate inputs
    if (!mongoose.isObjectIdOrHexString(studentId) || !mongoose.isObjectIdOrHexString(courseId)) {
    return res.status(400).json({ message: "Invalid studentId or courseId" });
    }
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 1000) {
    return res.status(400).json({ message: 'Explain why the course cannot be repeated, using 1 to 1000 characters.' });
    }

    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.studentType !== 'Advising') return res.status(400).json({ message: 'Exit exams are only for advising students.' });
    if (!assignedAdvisor(student, req.user)) return res.status(403).json({ message: 'Only the assigned advisor can request an exit exam for this student.' });
    const check = await eligibility.getExitExamEligibility(student, req.user._id);
    if (!check.eligible) return res.status(check.existingRequest ? 409 : 400).json({ message: check.reason });
    if (String(check.course.id) !== courseId) return res.status(400).json({ message: "Choose the student's single remaining failed course." });

    // 6. Create the request (using req.user._id from Mongoose)
    const request = await ExitExamRequest.create({
    student: studentId,
    course: courseId,
    advisor: req.user._id,
    reason: reason.trim(),
    });

    await notifications.safeEmit('EXIT_EXAM_REQUESTED', { studentId, dedupeKey: String(request._id) });
    return res.status(201).json({
    message: "Exit exam request submitted successfully",
    request,
    });
} catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: 'An exit-exam request is already pending for this course.' });
    console.error("Request exit exam failed:", error);
    return res.status(500).json({ message: "Internal server error" });
}
};

// ============================================================
// Req 109: Coordinator approves or rejects the request
// ============================================================
exports.reviewExitExam = async (req, res) => {
try {
    const { requestId } = req.params;
    const { status, coordinatorResponse } = req.body || {};

    if (!["Approved", "Rejected"].includes(status)) {
    return res.status(400).json({ message: "Status must be 'Approved' or 'Rejected'" });
    }

    if (!mongoose.isObjectIdOrHexString(requestId)) return res.status(400).json({ message: 'Invalid request ID' });
    if (typeof coordinatorResponse !== 'string' || !coordinatorResponse.trim() || coordinatorResponse.trim().length > 1000) return res.status(400).json({ message: 'Provide a response note of 1 to 1000 characters.' });
    const request = await ExitExamRequest.findById(requestId);
    if (!request) return res.status(404).json({ message: "Request not found" });
    if (request.status !== "Pending") return res.status(400).json({ message: "Already processed" });

    if (status === 'Approved') {
      const student = await Student.findById(request.student);
      if (!student || student.studentType !== 'Advising') return res.status(409).json({ message: 'The student is no longer eligible for an exit exam.' });
      const check = await eligibility.getExitExamEligibility(student, request.advisor, requestId);
      if (!check.eligible || String(check.course.id) !== String(request.course)) return res.status(409).json({ message: check.reason || 'The course is no longer eligible.' });
    }
    const reviewed = await ExitExamRequest.findOneAndUpdate(
      { _id: requestId, status: 'Pending' },
      { $set: { status, coordinatorResponse: coordinatorResponse.trim(), reviewedBy: req.user._id } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!reviewed) return res.status(409).json({ message: 'Another coordinator already reviewed this request. Refresh the list.' });

    await notifications.safeEmit('EXIT_EXAM_DECIDED', { studentId: request.student, dedupeKey: String(request._id), details: `${status}. ${coordinatorResponse.trim()}` });
    return res.status(200).json({ message: `Request ${status.toLowerCase()}`, request: reviewed });
} catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error("Review exit exam failed:", error);
    return res.status(500).json({ message: "Internal server error" });
}
};

// ============================================================
// Req 115: Advising student views status and response
// ============================================================
exports.getMyExitExamRequests = async (req, res) => {
try {
    const { studentId } = req.params;

    // Verify they are looking at their own record (unless they are staff)
    if (['student', 'advising-student'].includes(req.user.role) && String(req.user._id) !== studentId) {
    return res.status(403).json({ message: "You can only view your own requests" });
    }

    if (!mongoose.isObjectIdOrHexString(studentId)) return res.status(400).json({ message: 'Invalid student ID' });
    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (req.user.role !== 'student' && req.user.role !== 'coordinator' && !assignedAdvisor(student, req.user)) return res.status(403).json({ message: "You cannot view this student's exit-exam requests." });
    const requests = await ExitExamRequest.find({ student: studentId })
    .populate("course", "courseCode name")
    .populate("advisor", "fullName email")
    .populate("reviewedBy", "fullName")
    .sort({ createdAt: -1 });

    return res.status(200).json({ count: requests.length, requests });
} catch (error) {
    console.error("Get exit exam requests failed:", error);
    return res.status(500).json({ message: "Internal server error" });
}
};
exports.getEligibility = async (req, res) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.studentId)) return res.status(400).json({ message: 'Invalid student ID' });
    const student = await Student.findById(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (!assignedAdvisor(student, req.user)) return res.status(403).json({ message: 'Only the assigned advisor can check this student.' });
    if (student.studentType !== 'Advising') return res.status(400).json({ message: 'Exit exams are only for advising students.' });
    return res.json(await eligibility.getExitExamEligibility(student, req.user._id));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Exit-exam eligibility failed:', error.message);
    return res.status(500).json({ message: 'Could not check exit-exam eligibility.' });
  }
};
