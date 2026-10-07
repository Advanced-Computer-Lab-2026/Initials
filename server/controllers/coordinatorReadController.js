import mongoose from "mongoose";
import AcademicTerm from "../models/AcademicTerm.js";
import ScheduleTemplate from "../models/ScheduleTemplate.js";
import CourseOffering from "../models/CourseOffering.js";
import Slot from "../models/Slot.js";
import Student from "../models/Student.js";

import "../models/Course.js";

// ============================================================
// ⚠️  TEMPORARY DEV READ ENDPOINTS — Coordinator pages  ⚠️
// ============================================================
// These endpoints exist ONLY to unblock the Schedule Rendering
// frontend before Admin Catalog and Student Search teams ship
// their official read endpoints. Remove when their versions land.
// ============================================================

// GET /api/terms — list all academic terms
export async function listTerms(req, res) {
  try {
    const terms = await AcademicTerm.find().sort({
      academicYear: -1,
      season: 1,
    });

    return res.status(200).json({
      message: "Terms retrieved",
      terms,
    });
  } catch (error) {
    console.error("List terms failed:", error.name, error.message);
    return res.status(500).json({ message: "Could not retrieve terms" });
  }
}

// GET /api/schedule-templates
//   ?termId=&major=&semester=&isPublished=
// All query params optional.
export async function listScheduleTemplates(req, res) {
  try {
    const { termId, major, semester, isPublished } = req.query;

    const filter = {};

    if (termId) {
      if (!mongoose.isObjectIdOrHexString(termId)) {
        return res.status(400).json({ message: "Invalid termId" });
      }
      filter.term = termId;
    }

    if (major) {
      if (!["CS", "DMET"].includes(major)) {
        return res.status(400).json({ message: "Invalid major" });
      }
      filter.major = major;
    }

    if (semester !== undefined) {
      const semesterNumber = Number(semester);
      if (!Number.isInteger(semesterNumber) || semesterNumber < 1) {
        return res.status(400).json({ message: "Invalid semester" });
      }
      filter.semester = semesterNumber;
    }

    if (isPublished !== undefined) {
      filter.isPublished = isPublished === "true";
    }

    const templates = await ScheduleTemplate.find(filter)
      .populate("term", "academicYear season")
      .populate({
        path: "slots",
        populate: {
          path: "courseOffering",
          populate: { path: "course", select: "code name creditHours" },
        },
      })
      .sort({ createdAt: -1 });

    return res.status(200).json({
      message: "Schedule templates retrieved",
      count: templates.length,
      templates,
    });
  } catch (error) {
    console.error("List templates failed:", error.name, error.message);
    return res.status(500).json({ message: "Could not retrieve templates" });
  }
}

// GET /api/course-offerings?termId=X
export async function listCourseOfferings(req, res) {
  try {
    const { termId } = req.query;

    if (!termId || !mongoose.isObjectIdOrHexString(termId)) {
      return res.status(400).json({ message: "Provide a valid termId" });
    }

    const offerings = await CourseOffering.find({ term: termId })
      .populate("course", "code name creditHours")
      .lean();

    const offeringIds = offerings.map((o) => o._id);
    const slots = await Slot.find({
      courseOffering: { $in: offeringIds },
    }).lean();

    const slotsByOffering = new Map();
    for (const slot of slots) {
      const key = String(slot.courseOffering);
      if (!slotsByOffering.has(key)) slotsByOffering.set(key, []);
      slotsByOffering.get(key).push(slot);
    }

    const enriched = offerings.map((offering) => ({
      ...offering,
      slots: slotsByOffering.get(String(offering._id)) || [],
    }));

    return res.status(200).json({
      message: "Course offerings retrieved",
      count: enriched.length,
      offerings: enriched,
    });
  } catch (error) {
    console.error(
      "List course offerings failed:",
      error.name,
      error.message
    );
    return res.status(500).json({
      message: "Could not retrieve course offerings",
    });
  }
}

// GET /api/students?studentType=Normal&q=<text>
export async function listStudents(req, res) {
  try {
    const { studentType, q } = req.query;

    const filter = {};

    if (studentType) {
      if (!["Normal", "Advising"].includes(studentType)) {
        return res.status(400).json({ message: "Invalid studentType" });
      }
      filter.studentType = studentType;
    }

    if (q && q.trim()) {
      const safeQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { fullName: { $regex: safeQ, $options: "i" } },
        { studentId: { $regex: safeQ, $options: "i" } },
        { email: { $regex: safeQ, $options: "i" } },
      ];
    }

    const students = await Student.find(filter)
      .select(
        "studentId fullName email studentType major currentSemester " +
          "academicStanding accountStatus"
      )
      .sort({ fullName: 1 });

    return res.status(200).json({
      message: "Students retrieved",
      count: students.length,
      students,
    });
  } catch (error) {
    console.error("List students failed:", error.name, error.message);
    return res.status(500).json({ message: "Could not retrieve students" });
  }
}