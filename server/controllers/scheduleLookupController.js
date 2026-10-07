// ============================================================
// Read-only lookups used by the Schedule Rendering frontend
// (dropdowns for terms, students and schedulable slots).
//
// TEMPORARY: once the Admin Catalog team (terms, courses, slots)
// and Student Search team (students) ship their own GET routes,
// switch the frontend to those and delete this file.
// ============================================================

import mongoose from "mongoose";
import AcademicTerm from "../models/AcademicTerm.js";
import Student from "../models/Student.js";
import StudentSchedule from "../models/StudentSchedule.js";
import CourseOffering from "../models/CourseOffering.js";
import Slot from "../models/Slot.js";
import "../models/Course.js";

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
export async function listTerms(req, res) {
  try {
    const terms = await AcademicTerm.find()
      .sort({ startDate: -1, academicYear: -1 })
      .lean();

    return res.status(200).json({
      message: "Terms retrieved",
      terms: terms.map((term) => ({
        id: term._id,
        academicYear: term.academicYear,
        season: term.season,
        name: `${term.season} ${term.academicYear}`,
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
export async function listStudents(req, res) {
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

    const filter = studentType ? { studentType } : {};

    const students = await Student.find(filter)
      .select(
        "studentId fullName studentType major currentSemester accountStatus"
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
        accountStatus: student.accountStatus,
        currentGroup: groups.get(String(student._id)) ?? null,
      })),
    });
  } catch (error) {
    console.error("List students failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve students" });
  }
}

// GET /api/schedule-lookups/offerings?termId=&major=&semester=
// Published offerings available to a major/semester in a term,
// each with every slot a coordinator can put into a template.
export async function listSchedulableOfferings(req, res) {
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
      .populate("course", "code name creditHours")
      .lean();

    const slots = await Slot.find({
      courseOffering: { $in: offerings.map((offering) => offering._id) },
    }).lean();

    const slotsByOffering = new Map();

    for (const slot of slots) {
      const key = String(slot.courseOffering);
      if (!slotsByOffering.has(key)) slotsByOffering.set(key, []);

      slotsByOffering.get(key).push({
        id: slot._id,
        type: String(slot.type).toLowerCase(),
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
      });
    }

    const result = offerings
      .filter((offering) => offering.course)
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
          courseCode: offering.course.code,
          courseName: offering.course.name,
          creditHours: offering.course.creditHours,
          requiredSessions: {
            lecture: offering.requiredSessions?.lecture ?? 0,
            tutorial: offering.requiredSessions?.tutorial ?? 0,
            lab: offering.requiredSessions?.lab ?? 0,
          },
          slots: offeringSlots,
        };
      })
      .sort((first, second) =>
        first.courseCode.localeCompare(second.courseCode)
      );

    return res.status(200).json({
      message: "Schedulable offerings retrieved",
      offerings: result,
    });
  } catch (error) {
    console.error("List schedulable offerings failed:", error.name);
    return res.status(500).json({
      message: "Could not retrieve course offerings",
    });
  }
}
