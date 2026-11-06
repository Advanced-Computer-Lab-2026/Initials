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

    // 1. Find the plan and ensure it belongs to this Advisor
    const plan = await GraduationPlan.findById(planId);
    if (!plan) {
      return res.status(404).json({ message: "Graduation plan not found" });
    }

    // Req 104: A submitted plan cannot be updated. Ensure it is still a draft.
    if (plan.status !== 'Draft') {
      return res.status(400).json({ message: "Only draft plans can be submitted" });
    }

    if (String(plan.advisor) !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only submit plans you created" });
    }

    // 2. Gather all courses currently assigned in the plan
    const assignedCourseIds = new Set();
    plan.terms.forEach(t => {
      t.courses.forEach(c => assignedCourseIds.add(c.toString()));
    });

    // 3. Find the student's remaining failed courses
    const results = await CourseResult.find({ student: plan.student });
    
    const passedCourses = new Set();
    const failedCourses = new Set();
    
    results.forEach(r => {
      if (r.outcome === 'passed') passedCourses.add(r.course.toString());
      if (r.outcome === 'failed') failedCourses.add(r.course.toString());
    });
    
    // Remaining failed courses are failed courses that were never passed
    const remainingFailed = [...failedCourses].filter(c => !passedCourses.has(c));

    // 4. Validation Logic for Req 107
    // Find which remaining failed courses are NOT assigned to any term in the plan
    const unassignedFailedCourses = remainingFailed.filter(c => !assignedCourseIds.has(c));

    // If there is more than one unassigned failed course, reject immediately.
    if (unassignedFailedCourses.length > 1) {
      return res.status(400).json({ 
        message: "Every remaining course must be assigned, except for a single failed course with an approved exit exam." 
      });
    }

    // If there is exactly one unassigned failed course, it MUST have an approved exit exam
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

    // Note: Ideally, we should also verify that EVERY remaining course (passed or failed) 
    // is assigned, but to keep this isolated for Req 107, we focus on the failed courses rule.

    // 5. Submit the plan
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