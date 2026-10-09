const mongoose = require('mongoose');
const Student = require('../models/Student');
const { isAdvisor } = require('../utils/roles');
const StudentSchedule = require('../models/StudentSchedule');

// Register models used by populate().
require('../models/Term');
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');

function validId(value) {
  return (
    typeof value === "string" &&
    mongoose.isObjectIdOrHexString(value)
  );
}

// ============================================================
// Req 32: View a student's registered courses, per-course
// credit hours, and total registered credit hours.
// ============================================================
async function getRegisteredCourses(req, res) {
  try {
    const { studentId } = req.params;
    const { termId } = req.query;

    if (!validId(studentId) || !validId(termId)) {
      return res.status(400).json({
        message: "Provide valid studentId and termId values",
      });
    }

    const viewer = req.user;

    if (!viewer) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const staffRoles = ["coordinator", "administrator"];
    const isStudent = viewer.role === "student";
    const isStaff = staffRoles.includes(viewer.role) || isAdvisor(viewer);

    if (!isStudent && !isStaff) {
      return res.status(403).json({
        message: "You cannot view student registered courses",
      });
    }

    // Students can only view their own registered courses.
    if (isStudent && String(viewer._id) !== String(studentId).toLowerCase()) {
      return res.status(403).json({
        message: "You can only view your own registered courses",
      });
    }

    const student = await Student.findById(studentId)
      .select("studentId fullName studentType");

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const schedule = await StudentSchedule.findOne({
      student: student._id,
      term: termId,
      status: "Processed",
    })
      .populate("term", "academicYear season")
      .populate({
        path: "courses.courseOffering",
        populate: {
          path: "course",
          select: "courseCode name creditHours",
        },
      });

    if (!schedule) {
      return res.status(404).json({
        message:
          "No processed schedule is available for this student and term",
      });
    }

    if (!schedule.term || schedule.courses.length === 0) {
      return res.status(409).json({
        message: "The saved schedule has missing data",
      });
    }

    // Build the course list from stored snapshots.
    // Uses optional chaining to handle cases where a referenced
    // course or offering may have been deleted after processing.
    const courses = schedule.courses.map((assignment) => {
      const offering = assignment.courseOffering;
      const course = offering?.course;

      return {
        courseOfferingId: offering?._id?.toString() || null,
        courseCode: course?.courseCode || null,
        courseName: course?.name || null,
        creditHours: assignment.creditHours,
      };
    });

    // Trust the schema: creditHours is required, so it's always a number.
    // If it's ever missing, fail loudly instead of silently summing to zero.
    const missingCreditHours = courses.some(
      (c) => typeof c.creditHours !== "number"
    );

    if (missingCreditHours) {
      console.error(
        "Registered courses: schedule has entries with missing creditHours"
      );
      return res.status(409).json({
        message: "The saved schedule has inconsistent credit hour data",
      });
    }

    const totalCreditHours = courses.reduce(
      (sum, c) => sum + c.creditHours,
      0
    );

    // Diagnostic only: log if the computed total drifts from the snapshot.
    // Do not expose this discrepancy to the client to avoid contract ambiguity.
    if (totalCreditHours !== schedule.totalCreditHours) {
      console.warn(
        `Registered courses: totalCreditHours mismatch ` +
          `(computed=${totalCreditHours}, stored=${schedule.totalCreditHours}) ` +
          `for schedule ${schedule._id}`
      );
    }

    return res.status(200).json({
      message: "Registered courses retrieved",
      registeredCourses: {
        student: {
          id: student._id,
          studentId: student.studentId,
          fullName: student.fullName,
          studentType: student.studentType,
        },
        term: {
          id: schedule.term._id,
          academicYear: schedule.term.academicYear,
          season: schedule.term.season,
          name: `${schedule.term.season} ${schedule.term.academicYear}`,
        },
        studyGroup: schedule.studyGroup,
        courses,
        totalCreditHours,
      },
    });
  } catch (error) {
    console.error(
      "Get registered courses failed:",
      error.name,
      error.message
    );

    return res.status(500).json({
      message: "Could not retrieve the registered courses",
    });
  }
}

module.exports = {
  getRegisteredCourses,
};
