const notifications = require('../services/notificationDispatcher');
const mongoose = require('mongoose');
const GraduationPlan = require('../models/GraduationPlan');
const Student = require('../models/Student');
const planning = require('../services/graduationPlanRules');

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

    const student = await Student.findById(plan.student);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const ctx = await planning.loadPlanningContext(student);
    const check = planning.checkPlan(ctx, plan.terms.map(entry => ({ termId: String(entry.term), courseIds: entry.courses.map(String) })), { hoursReviews: plan.hoursReviews });
    if (check.errors.length || !check.complete) return res.status(409).json({ message: check.errors[0] || 'Place every remaining course before submitting the plan.', reasons: check.errors });

    const submitted = await GraduationPlan.findOneAndUpdate(
      { _id: planId, advisor: req.user._id, status: 'Draft', updatedAt: plan.updatedAt },
      { $set: { status: 'Submitted', submittedAt: new Date(), exitExam: check.coveredByExitExam ? { request: ctx.exitExamRequestId, course: ctx.exitExamCourseId } : null } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!submitted) return res.status(409).json({ message: 'The plan changed. Refresh it and check it again before submitting.' });

    await notifications.safeEmit('GRADUATION_PLAN_SUBMITTED', { studentId: plan.student, dedupeKey: `${plan._id}:${submitted.submittedAt}` });
    return res.status(200).json({
      message: "Graduation plan submitted successfully",
      plan: submitted
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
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

    if (status && !['Submitted', 'Accepted'].includes(status)) return res.status(400).json({ message: 'Only submitted or accepted plans can be listed here.' });
    let query = { status: { $in: ['Submitted', 'Accepted'] } };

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
    await notifications.safeEmit('GRADUATION_PLAN_DECIDED', { studentId: plan.student, dedupeKey: `${plan._id}:${plan.submittedAt}`, details: `${status}. ${plan.responseNote}` });
    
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
      .populate('terms.courses', 'courseCode name creditHours')
      .populate('exitExam.course', 'courseCode name');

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
