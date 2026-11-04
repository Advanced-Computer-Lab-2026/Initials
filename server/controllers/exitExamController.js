const mongoose = require('mongoose');
const ExitExamRequest = require('../models/ExitExamRequest');
const Student = require('../models/Student'); 
const Course = require('../models/Course');
const CourseResult = require('../models/CourseResult');
const CourseOffering = require('../models/CourseOffering');
const Term = require('../models/Term');

// ============================================================
// Req 108: Advisor requests an exit exam
// ============================================================
exports.requestExitExam = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { courseId, reason } = req.body;

    // 1. Validate inputs
    if (!mongoose.isObjectIdOrHexString(studentId) || !mongoose.isObjectIdOrHexString(courseId)) {
      return res.status(400).json({ message: "Invalid studentId or courseId" });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: "A reason is required explaining why the course cannot be repeated." });
    }

    // 2. Verify student & course exist
    const student = await Student.findById(studentId);
    const course = await Course.findById(courseId);
    if (!student || !course) {
      return res.status(404).json({ message: "Student or Course not found" });
    }

    // 3. Prevent duplicate pending requests
    const existingRequest = await ExitExamRequest.findOne({
      student: studentId,
      course: courseId,
      status: "Pending",
    });
    if (existingRequest) {
      return res.status(409).json({ message: "An exit exam request is already pending for this course" });
    }

    // 4. VALIDATION: Exactly one remaining failed course
    const results = await CourseResult.find({ student: studentId });
    
    const passedCourses = new Set();
    const failedCourses = new Set();
    
    results.forEach(r => {
      if (r.outcome === 'passed') passedCourses.add(r.course.toString());
      if (r.outcome === 'failed') failedCourses.add(r.course.toString());
    });
    
    const remainingFailed = [...failedCourses].filter(c => !passedCourses.has(c));
    
    if (remainingFailed.length !== 1) {
      return res.status(400).json({ 
        message: `Student must have exactly one remaining failed course. Currently, they have ${remainingFailed.length}.` 
      });
    }
    
    if (remainingFailed[0] !== courseId) {
      return res.status(400).json({ 
        message: "The requested course is not the student's only remaining failed course." 
      });
    }

    // 5. VALIDATION: Cannot be placed in upcoming terms
    const futureTerms = await Term.find({ termEnd: { $gte: new Date() } });
    const futureTermIds = futureTerms.map(t => t._id);

    const isOfferedInFuture = await CourseOffering.findOne({
      course: courseId,
      term: { $in: futureTermIds }
    });

    if (isOfferedInFuture) {
      return res.status(400).json({ 
        message: "This course is offered in an upcoming term. The Advisor must place the student in the regular offering rather than requesting an exit exam." 
      });
    }

    // 6. Create the request (using req.user._id from Mongoose)
    const request = await ExitExamRequest.create({
      student: studentId,
      course: courseId,
      advisor: req.user._id, 
      reason,
    });

    return res.status(201).json({
      message: "Exit exam request submitted successfully",
      request,
    });
  } catch (error) {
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
    const { status, coordinatorResponse } = req.body;

    if (!["Approved", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be 'Approved' or 'Rejected'" });
    }

    const request = await ExitExamRequest.findById(requestId);
    if (!request) return res.status(404).json({ message: "Request not found" });
    if (request.status !== "Pending") return res.status(400).json({ message: "Already processed" });

    request.status = status;
    request.coordinatorResponse = coordinatorResponse || "";
    request.reviewedBy = req.user._id; // Using Mongoose ID
    await request.save();

    return res.status(200).json({ message: `Request ${status.toLowerCase()}`, request });
  } catch (error) {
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

    const requests = await ExitExamRequest.find({ student: studentId })
      .populate("course", "code name")
      .populate("advisor", "fullName email")
      .populate("reviewedBy", "fullName")
      .sort({ createdAt: -1 });

    return res.status(200).json({ count: requests.length, requests });
  } catch (error) {
    console.error("Get exit exam requests failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};