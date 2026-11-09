const mongoose = require('mongoose');
const GraduationPlan = require('../models/GraduationPlan');
const CourseResult = require('../models/CourseResult');
const ExitExamRequest = require('../models/ExitExamRequest');

// ============================================================
// Req 107: Submit finalized graduation plan
// ============================================================
exports.submitGraduationPlan = async (req, res) => {
  try {
    const { planId } = req.params;

    if (!mongoose.isObjectIdOrHexString(planId)) {
      return res.status(400).json({ message: "Invalid planId" });
    }

    const plan = await GraduationPlan.findById(planId);
    if (!plan) {
      return res.status(404).json({ message: "Graduation plan not found" });
    }

    if (plan.status !== 'Draft') {
      return res.status(400).json({ message: "Only draft plans can be submitted" });
    }

    if (String(plan.advisor) !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only submit plans you created" });
    }

    const assignedCourseIds = new Set();
    plan.terms.forEach(t => {
      t.courses.forEach(c => assignedCourseIds.add(c.toString()));
    });

    const results = await CourseResult.find({ student: plan.student });
    
    const passedCourses = new Set();
    const failedCourses = new Set();
    
    results.forEach(r => {
      if (r.outcome === 'passed') passedCourses.add(r.course.toString());
      if (r.outcome === 'failed') failedCourses.add(r.course.toString());
    });
    
    const remainingFailed = [...failedCourses].filter(c => !passedCourses.has(c));
    const unassignedFailedCourses = remainingFailed.filter(c => !assignedCourseIds.has(c));

    if (unassignedFailedCourses.length > 1) {
      return res.status(400).json({ 
        message: "Every remaining course must be assigned, except for a single failed course with an approved exit exam." 
      });
    }

    if (unassignedFailedCourses.length === 1) {
      const exitExamRequest = await ExitExamRequest.findOne({
        student: plan.student,
        course: unassignedFailedCourses[0],
        status: "Approved"
      });

      if (!exitExamRequest) {
        return res.status(400).json({ 
          message: "The only unassigned course is a failed course, but it does not have an approved exit exam request." 
        });
      }
    }

    plan.status = 'Submitted';
    plan.submittedAt = new Date();
    await plan.save();

    return res.status(200).json({
      message: "Graduation plan submitted successfully",
      plan
    });
  } catch (error) {
    console.error("Submit graduation plan failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// ============================================================
// Reqs 110, 111, 112: View, filter, and search submitted plans
// ============================================================
exports.getSubmittedPlans = async (req, res) => {
  try {
    const { role, _id } = req.user;
    const { status, advisor, startDate, endDate, q } = req.query;

    let query = { status: { $ne: 'Draft' } };

    if (role === 'ta' || role === 'advisor') {
      query.advisor = _id; 
    }

    if (status) query.status = status;
    if (advisor && role === 'coordinator') query.advisor = advisor;
    
    if (startDate || endDate) {
      query.submittedAt = {};
      if (startDate) query.submittedAt.$gte = new Date(startDate);
      if (endDate) query.submittedAt.$lte = new Date(endDate);
    }

    if (q) {
      const Student = require('../models/Student');
      const User = require('../models/User');
      
      const matchedStudents = await Student.find({ studentId: { $regex: q, $options: 'i' } }).select('_id');
      const matchedAdvisors = await User.find({
        $or: [
          { fullName: { $regex: q, $options: 'i' } },
          { email: { $regex: q, $options: 'i' } }
        ]
      }).select('_id');

      const studentIds = matchedStudents.map(s => s._id);
      const advisorIds = matchedAdvisors.map(a => a._id);

      query.$or = [
        { student: { $in: studentIds } },
        { advisor: { $in: advisorIds } }
      ];
    }

    const plans = await GraduationPlan.find(query)
      .populate('student', 'fullName studentId email')
      .populate('advisor', 'fullName email')
      .populate('terms.term', 'academicYear season')
      .populate('terms.courses', 'courseCode name')
      .sort({ submittedAt: -1 });

    return res.status(200).json({
      count: plans.length,
      plans
    });

  } catch (error) {
    console.error("Get submitted plans failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// ============================================================
// Req 113: Coordinator accepts or rejects a submitted plan
// ============================================================
exports.reviewGraduationPlan = async (req, res) => {
  try {
    const { planId } = req.params;
    const { status, responseNote } = req.body;

    if (!["Accepted", "Rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be 'Accepted' or 'Rejected'" });
    }

    const plan = await GraduationPlan.findById(planId);
    if (!plan) {
      return res.status(404).json({ message: "Graduation plan not found" });
    }

    if (plan.status !== 'Submitted') {
      return res.status(400).json({ message: "Only submitted plans can be reviewed" });
    }

   // ... inside reviewGraduationPlan ...
    plan.responseNote = responseNote || "";
    
    if (status === 'Accepted') {
      plan.status = 'Accepted';
    } else {
      // Req 113: Rejection returns the plan to the Advisor as a private Draft
      plan.status = 'Draft'; 
    }

    await plan.save();
    
    return res.status(200).json({
      message: `Graduation plan ${status.toLowerCase()} successfully`,
      plan
    });
  } catch (error) {
    console.error("Review graduation plan failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

// ============================================================
// Req 114: Advising Student views their accepted plan
// ============================================================
exports.getMyAcceptedPlan = async (req, res) => {
  try {
    const { studentId } = req.params;

    if (['student', 'advising-student'].includes(req.user.role) && String(req.user._id) !== studentId) {
      return res.status(403).json({ message: "You can only view your own graduation plan" });
    }

    const plan = await GraduationPlan.findOne({
      student: studentId,
      status: 'Accepted'
    })
      .populate('advisor', 'fullName email')
      .populate('terms.term', 'academicYear season')
      .populate('terms.courses', 'courseCode name creditHours');

    if (!plan) {
      return res.status(404).json({ message: "No accepted graduation plan found for this student" });
    }

    return res.status(200).json({
      message: "Accepted graduation plan retrieved",
      plan
    });
  } catch (error) {
    console.error("Get accepted plan failed:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};