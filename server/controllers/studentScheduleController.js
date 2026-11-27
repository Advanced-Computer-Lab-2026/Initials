const mongoose = require('mongoose');
const Student = require('../models/Student');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const { normalBachelorPlan, offeringMatchesStudent, lockNormalPlan } = require('../services/normalBachelorPlan');
const CourseResult = require('../models/CourseResult');
const { Slot } = require('../models/Slot');
require('../models/Course');
require('../models/CourseOffering');

function validId(value) {
  return (
    typeof value === "string" && mongoose.isObjectIdOrHexString(value)
  );
}

// Group template slots by their parent course offering.
// Each offering gets its own entry with lecture/tutorial/lab arrays.
function groupSlotsByOffering(slots) {
  const byOffering = new Map();

  for (const slot of slots) {
    const offering = slot.courseOffering;
    if (!offering) continue;

    const offId = offering._id.toString();

    if (!byOffering.has(offId)) {
      byOffering.set(offId, {
        offering,
        lectures: [],
        tutorials: [],
        labs: [],
      });
    }

    const entry = byOffering.get(offId);
    const type = slot.type.toLowerCase();

    if (type === "lecture") entry.lectures.push(slot._id);
    else if (type === "tutorial") entry.tutorials.push(slot._id);
    else if (type === "lab") entry.labs.push(slot._id);
  }

  return byOffering;
}

// ============================================================
// Req 30: Assign or reassign a Normal student to a standard
// schedule group. Creates (or replaces) their processed schedule
// from the group's published template.
// ============================================================
async function assignStudentToGroup(req, res) {
  try {
    const { studentId } = req.params;
    const { term, studyGroup } = req.body || {};

    // 1. Validate the request fields.
    if (!validId(studentId)) {
      return res.status(400).json({ message: "Invalid student ID" });
    }
    if (!validId(term)) {
      return res.status(400).json({ message: "Invalid term ID" });
    }
    if (typeof studyGroup !== "string" || !studyGroup.trim()) {
      return res.status(400).json({
        message: "studyGroup is required and must be a non-empty string",
      });
    }

    const cleanGroup = studyGroup.trim();

    // 2. Load the student.
    const student = await Student.findById(studentId);
    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }
    if (student.studentType !== "Normal") {
      return res.status(400).json({
        message:
          "Only Normal students can be assigned to standard schedule groups",
      });
    }
    if (!student.isActive) {
      return res.status(400).json({
        message: "Cannot assign a schedule to an inactive student",
      });
    }

    // 3. Find the matching PUBLISHED template.
    const template = await ScheduleTemplate.findOne({
      term,
      major: student.major,
      semester: normalBachelorPlan(student)?.curriculumSemester ?? student.currentSemester,
      studyGroup: cleanGroup,
      isPublished: true,
    }).populate({
      path: "slots",
      populate: {
        path: "courseOffering",
        populate: { path: "course" },
      },
    });

    if (!template) {
      return res.status(404).json({
        message:
          "No published template found for this student's major, semester and study group in the selected term",
      });
    }

    // 4. Group template slots by offering.
    const byOffering = groupSlotsByOffering(template.slots);
    const semesterPlan = normalBachelorPlan(student);
    if (semesterPlan?.courseworkNow && student.currentSemester === 8) {
      const results = await CourseResult.find({ student: student._id, countsTowardCompletion: true, outcome: { $in: ['passed', 'exempt'] } }).lean();
      const completed = new Set(results.map(result => String(result.course)));
      for (const { offering } of byOffering.values()) {
        const course = offering.course;
        if (!course || !offering.isPublished || String(offering.term) !== String(term) || !offeringMatchesStudent(offering, student)) {
          return res.status(409).json({ message: 'The exchanged template must use published offerings for this major and semester-10 coursework.' });
        }
        if (completed.has(String(course._id)) || (course.prerequisites || []).some(id => !completed.has(String(id)))) {
          return res.status(409).json({ message: `${course.courseCode} is completed or has unmet prerequisites. Choose another template or select eligible courses in the coursework builder.` });
        }
      }
    }

    // 5. Build the course assignment list with credit hours.
    const courses = [];
    let totalCreditHours = 0;

    for (const entry of byOffering.values()) {
      const creditHours = entry.offering.course?.creditHours || 0;
      totalCreditHours += creditHours;

      courses.push({
        courseOffering: entry.offering._id,
        lectureSlots: entry.lectures,
        tutorialSlots: entry.tutorials,
        labSlots: entry.labs,
        creditHours,
      });
    }

    if (courses.length === 0) {
      return res.status(400).json({
        message: "The selected template has no valid course offerings",
      });
    }

    // 6. Create or replace the student's schedule for this term.
    const existing = await StudentSchedule.findOne({
      student: student._id,
      term,
    });
    if (existing && (existing.status === 'Draft' || existing.bachelorProject?.season)) {
      return res.status(409).json({ message: 'This term has a bachelor schedule or draft. Manage its courses in the bachelor schedule builder instead of assigning a standard group.' });
    }

    // Seats: the student leaves the slots of their old group and takes one seat
    // in each slot of the new one. A full slot stops the whole assignment.
    const slotIdsOf = (list) =>
      list.flatMap((course) => [...course.lectureSlots, ...course.tutorialSlots, ...course.labSlots]).map(String);
    const oldSlotIds = existing ? slotIdsOf(existing.courses) : [];
    const newSlotIds = slotIdsOf(courses);
    const leaving = oldSlotIds.filter((id) => !newSlotIds.includes(id));
    const joining = newSlotIds.filter((id) => !oldSlotIds.includes(id));

    let schedule;
    let fullSlot = null;
    const message = existing ? "Student schedule reassigned" : "Student assigned to schedule group";
    const status = existing ? 200 : 201;

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        if ([8, 10].includes(student.currentSemester)) await lockNormalPlan(student, session);
        fullSlot = null;

        await Slot.updateMany(
          { _id: { $in: leaving }, assignedCount: { $gt: 0 } },
          { $inc: { assignedCount: -1 } },
          { session }
        );

        for (const slotId of joining) {
          // The capacity check and the increment are one atomic step, so two
          // coordinators cannot both take the last seat.
          const taken = await Slot.findOneAndUpdate(
            { _id: slotId, $expr: { $lt: ["$assignedCount", "$capacity"] } },
            { $inc: { assignedCount: 1 } },
            { session }
          );
          if (!taken) {
            fullSlot = template.slots.find((slot) => String(slot._id) === slotId);
            throw new Error("SLOT_FULL");
          }
        }

        if (existing) {
          existing.template = template._id;
          existing.studyGroup = cleanGroup;
          existing.courses = courses;
          existing.totalCreditHours = totalCreditHours;
          existing.processedAt = new Date();
          schedule = await existing.save({ session });
        } else {
          [schedule] = await StudentSchedule.create(
            [
              {
                student: student._id,
                term,
                template: template._id,
                studyGroup: cleanGroup,
                status: "Processed",
                courses,
                totalCreditHours,
                processedAt: new Date(),
              },
            ],
            { session }
          );
        }
      });
    } catch (error) {
      if (error.message !== "SLOT_FULL") throw error;
      const code = fullSlot?.courseOffering?.course?.courseCode ?? "A course";
      return res.status(409).json({
        message: `${code} ${fullSlot?.type ?? "slot"} group ${fullSlot?.groupNumber ?? ""} is full. Choose another tutorial or raise its capacity.`,
      });
    } finally {
      await session.endSession();
    }

    await require('../services/notificationDispatcher').safeEmit('SCHEDULE_PROCESSED', {
      studentId: student._id, dedupeKey: `${schedule._id}:${schedule.processedAt?.toISOString()}`,
    });
    // 7. Return the schedule with populated references.
    const populated = await StudentSchedule.findById(schedule._id)
      .populate("student", "studentId fullName email major currentSemester")
      .populate("term", "academicYear season")
      .populate({
        path: "courses.courseOffering",
        populate: { path: "course" },
      })
      .populate("courses.lectureSlots")
      .populate("courses.tutorialSlots")
      .populate("courses.labSlots");

    return res.status(status).json({ message, schedule: populated });
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ message: error.message });
    console.error("Assign student to group failed:", error.name, error.message);

    return res.status(500).json({
      message: "Could not assign the student to a schedule group",
    });
  }
}

module.exports = {
  assignStudentToGroup,
};
