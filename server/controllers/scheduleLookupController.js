// ============================================================
// Read-only lookups used by the Schedule Rendering frontend
// (dropdowns for terms, students and schedulable slots).
//
// TEMPORARY: once the Admin Catalog team (terms, courses, slots)
// and Student Search team (students) ship their own GET routes,
// switch the frontend to those and delete this file.
// ============================================================

const mongoose = require('mongoose');
const Term = require('../models/Term');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const { normalBachelorPlan } = require('../services/normalBachelorPlan');
const CourseOffering = require('../models/CourseOffering');
require('../models/Slot');
const { requiredSessionsOf } = require('../utils/groupRules');
const Course = require('../models/Course');
const { pickCurrentTerm } = require('../utils/termRules');
const { isAdvisor } = require('../utils/roles');

const DAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

const TYPE_ORDER = ["lecture", "tutorial", "lab"];

function validId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

// GET /api/schedule-lookups/terms
async function listTerms(req, res) {
  try {
    const terms = await Term.find()
      .sort({ termStart: -1, academicYear: -1 })
      .lean();

    return res.status(200).json({
      message: "Terms retrieved",
      terms: terms.map((term) => ({
        id: term._id,
        academicYear: term.academicYear,
        season: term.season,
        name: `${term.season} ${term.academicYear}`,
        isCurrent: !!term.isCurrent,
      })),
    });
  } catch (error) {
    console.error("List terms failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve terms" });
  }
}

// GET /api/schedule-lookups/students?termId=&studentType=
// When termId is given, each student includes their current study group
// in that term (or null if they have no processed schedule).
async function listStudents(req, res) {
  try {
    const { termId, studentType } = req.query;

    if (termId !== undefined && !validId(termId)) {
      return res.status(400).json({ message: "Invalid term ID" });
    }

    if (
      studentType !== undefined &&
      !["Normal", "Advising"].includes(studentType)
    ) {
      return res.status(400).json({
        message: "studentType must be Normal or Advising",
      });
    }

    const filter = { role: 'student', studentType: studentType || { $in: ['Normal', 'Advising'] } };

    const students = await Student.find(filter)
      .select(
        "studentId fullName studentType major currentSemester isActive"
      )
      .sort({ fullName: 1 })
      .lean();

    const groups = new Map();

    if (termId) {
      const schedules = await StudentSchedule.find({
        term: termId,
        student: { $in: students.map((student) => student._id) },
      })
        .select("student studyGroup")
        .lean();

      for (const schedule of schedules) {
        groups.set(String(schedule.student), schedule.studyGroup);
      }
    }

    return res.status(200).json({
      message: "Students retrieved",
      students: students.map((student) => ({
        id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        studentType: student.studentType,
        major: student.major,
        currentSemester: student.currentSemester,
        accountStatus: student.isActive ? "active" : "inactive",
        currentGroup: groups.get(String(student._id)) ?? null,
      })),
    });
  } catch (error) {
    console.error("List students failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve students" });
  }
}

// GET /api/schedule-lookups/students/:studentId/current-term
// The current term (the same one for every student, whatever their semester) together with
// this student's semester and their study group in that term, if they have one.
async function getStudentCurrentTerm(req, res) {
  try {
    const { studentId } = req.params;
    if (!validId(studentId)) {
      return res.status(400).json({ message: "Invalid student ID" });
    }

    const viewer = req.user;
    const isSelf = viewer.role === "student" && String(viewer._id) === studentId;
    const isStaff = ["coordinator", "administrator"].includes(viewer.role) || isAdvisor(viewer);
    if (!isSelf && !isStaff) {
      return res.status(403).json({ message: "You cannot view this student's term" });
    }

    const student = await Student.findById(studentId).select("currentSemester studentType bachelorSemester").lean();
    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const term = pickCurrentTerm(await Term.find().lean());

    if (!term) {
      return res.status(200).json({ term: null, semester: normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester, currentSemester: student.currentSemester, currentGroup: null });
    }

    const schedule = await StudentSchedule.findOne({ term: term._id, student: student._id })
      .select("studyGroup")
      .lean();

    return res.status(200).json({
      term: { id: term._id, season: term.season, academicYear: term.academicYear, name: `${term.season} ${term.academicYear}` },
      semester: normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester,
      currentSemester: student.currentSemester,
      currentGroup: schedule?.studyGroup ?? null,
    });
  } catch (error) {
    console.error("Current term lookup failed:", error.name);
    return res.status(500).json({ message: "Could not work out the student's current term" });
  }
}

// GET /api/schedule-lookups/offerings?termId=&major=&semester=
// Published offerings available to a major/semester in a term,
// each with every slot a coordinator can put into a template.
async function listSchedulableOfferings(req, res) {
  try {
    const { termId, major } = req.query;
    const semester = Number(req.query.semester);

    if (
      !validId(termId) ||
      !["CS", "DMET"].includes(major) ||
      !Number.isInteger(semester) ||
      semester < 1
    ) {
      return res.status(400).json({
        message: "Provide a valid termId, major and semester",
      });
    }

    const offerings = await CourseOffering.find({
      term: termId,
      isPublished: true,
      eligibleGroups: { $elemMatch: { major, semester } },
    })
      .populate("course", "courseCode name creditHours lectureHours tutorialHours labHours recommendedSemester")
      .populate("slots")
      .lean();

    // Slot payloads carry the group number as text, which is what the schedule screens compare against.
    const slotsByOffering = new Map(
      offerings.map((offering) => [
        String(offering._id),
        offering.slots.filter(Boolean).map((slot) => ({
          id: slot._id,
          type: String(slot.type).toLowerCase(),
          groupNumber: String(slot.groupNumber),
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room,
        })),
      ])
    );

    const result = offerings
      .filter((offering) => offering.course?.recommendedSemester === semester)
      .map((offering) => {
        const offeringSlots = slotsByOffering.get(String(offering._id)) || [];

        offeringSlots.sort(
          (first, second) =>
            TYPE_ORDER.indexOf(first.type) - TYPE_ORDER.indexOf(second.type) ||
            first.groupNumber.localeCompare(second.groupNumber, undefined, {
              numeric: true,
            }) ||
            DAYS.indexOf(first.day) - DAYS.indexOf(second.day) ||
            first.startTime.localeCompare(second.startTime)
        );

        return {
          id: offering._id,
          courseCode: offering.course.courseCode,
          courseName: offering.course.name,
          creditHours: offering.course.creditHours,
          requiredSessions: requiredSessionsOf(offering.slots, offering.course),
          slots: offeringSlots,
        };
      })
      .sort((first, second) =>
        first.courseCode.localeCompare(second.courseCode)
      );

    // Catalogue courses for this major and semester that cannot be scheduled yet, and why.
    const ready = new Set(result.map((offering) => offering.courseCode));
    const pending = (
      await Course.find({ facultyMajor: major, recommendedSemester: semester })
        .select("courseCode name")
        .sort({ courseCode: 1 })
        .lean()
    ).filter((course) => !ready.has(course.courseCode));

    const termOfferings = await CourseOffering.find({
      term: termId,
      course: { $in: pending.map((course) => course._id) },
    })
      .select("course isPublished")
      .lean();
    const offeringByCourse = new Map(
      termOfferings.map((offering) => [String(offering.course), offering])
    );

    const unavailableCourses = pending.map((course) => {
      const offering = offeringByCourse.get(String(course._id));
      return {
        courseCode: course.courseCode,
        courseName: course.name,
        reason: !offering
          ? "No course offering in this term yet"
          : !offering.isPublished
            ? "Its course offering in this term is not published"
            : `Its course offering is not open to ${major} semester ${semester}`,
      };
    });

    return res.status(200).json({
      message: "Schedulable offerings retrieved",
      offerings: result,
      unavailableCourses,
    });
  } catch (error) {
    console.error("List schedulable offerings failed:", error.name);
    return res.status(500).json({
      message: "Could not retrieve course offerings",
    });
  }
}

module.exports = {
  listTerms,
  listStudents,
  listSchedulableOfferings,
  getStudentCurrentTerm,
};
