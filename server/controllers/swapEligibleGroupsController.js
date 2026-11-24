const mongoose = require('mongoose');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const { normalBachelorPlan } = require('../services/normalBachelorPlan');

// Register models used by populate().
require('../models/Term');
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');

const DAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

function validId(value) {
  return (
    typeof value === "string" && mongoose.isObjectIdOrHexString(value)
  );
}

// Extract the unique course-code set from a StudentSchedule's courses[].
// Returns null if any course's code cannot be resolved (corrupt data).
function courseCodesFromSchedule(courses) {
  const codes = new Set();
  for (const assignment of courses) {
    const code = assignment.courseOffering?.course?.courseCode;
    if (!code) return null;
    codes.add(code);
  }
  return codes;
}

// Extract the unique course-code set from a template's slots[].
// Returns null if any slot's courseOffering.course cannot be resolved.
function courseCodesFromSlots(slots) {
  const codes = new Set();
  for (const slot of slots) {
    const code = slot.courseOffering?.course?.courseCode;
    if (!code) return null;
    codes.add(code);
  }
  return codes;
}

// Two sets are equal iff they have the same elements (order-independent).
function setsMatch(a, b) {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

// Render a template's populated slots as { sessions, daysOff }.
// Matches the shape Req 31 returns so the frontend can reuse its calendar.
//
// PRECONDITION: every slot's courseOffering.course is populated.
// The caller guarantees this by rejecting templates whose
// courseCodesFromSlots returned null.
function renderTemplateSchedule(slots) {
  const sessions = [];

  for (const slot of slots) {
    const course = slot.courseOffering.course;

    sessions.push({
      id: slot._id.toString(),
      courseCode: course.courseCode,
      courseName: course.name,
      type: slot.type,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
    });
  }

  sessions.sort((first, second) => {
    const dayDifference =
      DAYS.indexOf(first.day) - DAYS.indexOf(second.day);
    return (
      dayDifference || first.startTime.localeCompare(second.startTime)
    );
  });

  const occupiedDays = new Set(sessions.map((s) => s.day));
  const daysOff = DAYS.filter((day) => !occupiedDays.has(day));

  return { sessions, daysOff };
}

// ============================================================
// Req 34: A Normal student views eligible destination group
// numbers and their complete weekly schedules for a whole-
// schedule swap.
//
// A destination group is eligible iff:
//   - it is a PUBLISHED template in the same term,
//   - it is for the same major and semester (group numbers are
//     only meaningful within a major/semester context),
//   - its exact course-code set equals the student's registered set
//     (no additions, no missing subjects), and
//   - it is NOT the student's own current group.
// ============================================================
async function getSwapEligibleGroups(req, res) {
  try {
    const { studentId } = req.params;
    const { termId } = req.query;

    // 1. Validate IDs before touching the DB.
    if (!validId(studentId) || !validId(termId)) {
      return res.status(400).json({
        message: "Provide valid studentId and termId values",
      });
    }

    // 2. Authentication / authorization.
    const viewer = req.user;

    if (!viewer) {
      return res.status(401).json({ message: "Authentication required" });
    }

    if (viewer.role !== "student") {
      return res.status(403).json({
        message: "Only students can view swap-eligible groups",
      });
    }

    if (String(viewer._id) !== String(studentId).toLowerCase()) {
      return res.status(403).json({
        message: "You can only view your own swap-eligible groups",
      });
    }

    // 3. Load the student.
    const student = await Student.findById(studentId).select(
      "studentId fullName studentType major currentSemester bachelorSemester"
    );

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    if (student.studentType !== "Normal") {
      return res.status(400).json({
        message:
          "Only Normal students can view standard schedule swap groups",
      });
    }

    // 4. Load the student's current processed schedule (with codes).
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
          select: "courseCode name",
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

    const studentCodes = courseCodesFromSchedule(schedule.courses);

    if (!studentCodes) {
      console.error(
        `Swap-eligible groups: schedule ${schedule._id} has unresolved ` +
          `course references`
      );
      return res.status(409).json({
        message: "The saved schedule has inconsistent course data",
      });
    }

    // 5. Find candidate templates: same term, published, same major and
    //    semester, and not the student's own group.
    const templates = await ScheduleTemplate.find({
      term: termId,
      isPublished: true,
      major: student.major,
      semester: normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester,
      studyGroup: { $ne: schedule.studyGroup },
    }).populate({
      path: "slots",
      populate: {
        path: "courseOffering",
        populate: {
          path: "course",
          select: "courseCode name",
        },
      },
    });

    // 6. Filter to templates whose course-code set exactly matches.
    const eligibleGroups = [];

    for (const template of templates) {
      const templateCodes = courseCodesFromSlots(template.slots);

      // A template with a broken slot has an unknown course set.
      // It cannot be a valid destination — skip it, but log the anomaly.
      if (!templateCodes) {
        console.warn(
          `Swap-eligible groups: template ${template._id} has unresolved ` +
            `slot references; skipping`
        );
        continue;
      }

      if (!setsMatch(studentCodes, templateCodes)) continue;

      const { sessions, daysOff } = renderTemplateSchedule(template.slots);

      eligibleGroups.push({
        templateId: template._id,
        studyGroup: template.studyGroup,
        major: template.major,
        semester: template.semester,
        sessions,
        daysOff,
      });
    }

    // Stable ordering by group number for the frontend.
    eligibleGroups.sort((a, b) =>
      String(a.studyGroup).localeCompare(String(b.studyGroup))
    );

    // 7. Return the payload.
    return res.status(200).json({
      message: "Eligible swap groups retrieved",
      swapEligibleGroups: {
        student: {
          id: student._id,
          studentId: student.studentId,
          fullName: student.fullName,
        },
        term: {
          id: schedule.term._id,
          academicYear: schedule.term.academicYear,
          season: schedule.term.season,
          name: `${schedule.term.season} ${schedule.term.academicYear}`,
        },
        currentGroup: schedule.studyGroup,
        courseCodes: Array.from(studentCodes).sort(),
        eligibleGroups,
      },
    });
  } catch (error) {
    console.error(
      "Get swap-eligible groups failed:",
      error.name,
      error.message
    );

    return res.status(500).json({
      message: "Could not retrieve swap-eligible groups",
    });
  }
}

module.exports = {
  getSwapEligibleGroups,
  // Shared with the swap request service (Reqs 35, 36).
  courseCodesFromSlots,
  setsMatch,
  renderTemplateSchedule,
};
