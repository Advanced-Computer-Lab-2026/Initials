const mongoose = require('mongoose');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');

// Register models used by populate().
require('../models/Term');
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');
const { requiredSessionsOf } = require('../utils/groupRules');
const { getLatestActions } = require('../services/studentWorkflow');
const { getWorkflowState } = require('../services/workflowStatus');

// Stages in which an advising student's schedule is still being drafted by the advisor.
const DRAFT_STAGES = ["Not Started", "Draft", "Reopened"];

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
    typeof value === "string" &&
    mongoose.isObjectIdOrHexString(value)
);
}

async function getProcessedWeeklySchedule(req, res) {
try {
    const { studentId } = req.params;
    const { termId } = req.query;

    if (!validId(studentId) || !validId(termId)) {
    return res.status(400).json({
        message: "Provide valid studentId and termId values",
    });
    }

    // req.user is the signed-in account, set by the protect middleware.
    const viewer = req.user;

    if (!viewer) {
    return res.status(401).json({
        message: "Authentication required",
    });
    }

    const staffRoles = [
    "ta", "coordinator", "administrator"
    ];

    const isStudent = viewer.role === "student";
    const isStaff = staffRoles.includes(viewer.role);

    if (!isStudent && !isStaff) {
    return res.status(403).json({
        message: "You cannot view student schedules",
    });
    }

    // Students can only request their own schedule.
    if (
    isStudent &&
    String(viewer._id) !== studentId.toLowerCase()
    ) {
    return res.status(403).json({
        message: "You can only view your own schedule",
    });
    }

    const student = await Student.findById(studentId)
    .select("studentId fullName studentType currentSemester");

    if (!student) {
    return res.status(404).json({
        message: "Student not found",
    });
    }

    /*
     * Req 31: coordinators and administrators may view any student's schedule.
     * An advisor (a teaching assistant in the advising system) may view
     * advising schedules and normal bachelor drafts in semesters 8–10.
     */
    if (
    viewer.role === "ta" &&
    student.studentType !== "Advising" && ![8, 10].includes(student.currentSemester)
    ) {
    return res.status(403).json({
        message:
        "Advisors can view the schedules of advising students only",
    });
    }

    // Advisors removed from the advising system keep their account but not the advisor work.
    if (viewer.role === "ta" && !viewer.inAdvisingSystem) {
    return res.status(403).json({
        message: "You are not in the advising system.",
    });
    }

    /*
     * An advising student's schedule moves through stages (draft, ready for
     * student review, ... processed). The stage is derived from the student's
     * latest workflow action, never stored. Staff see every stage; the student
     * sees it only once it has been sent for review.
     */
    const isAdvising = student.studentType === "Advising";
    let stage = "Processed";

    if (isAdvising) {
    const latest = (await getLatestActions([student._id], termId)).get(String(student._id));
    stage = getWorkflowState("Advising", latest?.action).status;
    }

    const hiddenFromStudent = isStudent && isAdvising;
    const notReady = {
    message: "Your schedule is not ready for review yet",
    };

    if (hiddenFromStudent && DRAFT_STAGES.includes(stage)) {
    return res.status(404).json(notReady);
    }

    // An incomplete draft stays hidden from the student; staff are told what is wrong.
    const incomplete = (message) =>
    hiddenFromStudent
        ? res.status(404).json(notReady)
        : res.status(409).json({ message });

    const schedule = await StudentSchedule.findOne({
    student: student._id,
    term: termId,
    // Normal bachelor drafts are visible to staff; students only see processed normal schedules.
    ...(!isAdvising && isStudent ? { status: "Processed" } : {}),
    })
    .populate("term", "academicYear season advisingDeadline")
    .populate({
        path: "courses.courseOffering",
        populate: [
          { path: "course", select: "courseCode name lectureHours tutorialHours labHours" },
          { path: "slots", select: "type groupNumber" },
        ],
    })
    .populate("courses.lectureSlots")
    .populate("courses.tutorialSlots")
    .populate("courses.labSlots");

    if (!schedule) {
    return res.status(404).json({
        message: isAdvising
        ? "No schedule is available for this student and term"
        : "No processed schedule is available for this student and term",
    });
    }

    if (isAdvising && schedule.scheduleType === 'Advising') {
      if (schedule.status === 'Processed') stage = 'Processed';
      else if (schedule.status === 'Draft') stage = 'Draft';
      else if (DRAFT_STAGES.includes(stage)) stage = 'Ready for Student Review';
      if (isStudent && schedule.status === 'Draft') return res.status(404).json(notReady);
    }

    if (!isAdvising && viewer.role === 'ta' && !schedule.bachelorProject?.season && schedule.status !== 'Draft') {
      return res.status(403).json({ message: 'Advisors may view normal students only while building a bachelor schedule.' });
    }
    if (!isAdvising && schedule.status === 'Draft') {
      if (isStudent) return res.status(404).json(notReady);
      stage = 'Draft';
    }
    const isDraft = schedule.status === 'Draft' && DRAFT_STAGES.includes(stage);

    const emptyDraft = schedule.courses.length === 0 && !schedule.bachelorProject?.season;
    if (!schedule.term || (emptyDraft && !isDraft)) {
    return incomplete("The saved schedule has missing data");
    }

    const sessions = [];
    const missing = emptyDraft ? ['Course selection'] : [];

    const slotFields = [
    ["lectureSlots", "Lecture"],
    ["tutorialSlots", "Tutorial"],
    ["labSlots", "Lab"],
    ];

    for (const assignment of schedule.courses) {
    const offering = assignment.courseOffering;
    const course = offering?.course;

    if (!course) {
        return incomplete("A course referenced by the schedule is unavailable");
    }

    for (const [field, expectedType] of slotFields) {
        const slots = assignment[field];

        // Detect missing required sessions, including deleted references.
        const required =
        requiredSessionsOf(offering.slots, offering.course)[expectedType.toLowerCase()];

        if (
        !Number.isInteger(required) ||
        slots.length !== required
        ) {
        if (!isDraft) return incomplete("The saved schedule has missing or inconsistent sessions");
        missing.push(`${course.courseCode} ${expectedType.toLowerCase()}`);
        }

        for (const slot of slots) {
        if (
            !slot ||
            String(slot.type).toLowerCase() !== expectedType.toLowerCase() ||
            !DAYS.includes(slot.day) ||
            !offering.slots.some((item) => String(item._id) === String(slot._id))
        ) {
            return incomplete("The saved schedule contains an invalid session");
        }

        sessions.push({
            id: slot._id.toString(),
            courseOfferingId: offering._id.toString(),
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
    }
    }

    sessions.sort((first, second) => {
    const dayDifference =
        DAYS.indexOf(first.day) - DAYS.indexOf(second.day);

    return (
        dayDifference ||
        first.startTime.localeCompare(second.startTime)
    );
    });

    const occupiedDays = new Set(
    sessions.map((session) => session.day)
    );

    const daysOff = DAYS.filter(
    (day) => !occupiedDays.has(day)
    );

    return res.status(200).json({
    message: "Processed weekly schedule retrieved",
    schedule: {
        id: schedule._id,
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
advisingDeadline: schedule.term.advisingDeadline,
},
        // Advising uses the workflow stage; normal schedules use their saved draft/processed status.
        status: isAdvising && schedule.status === 'Ready for Student Review' ? 'Ready for Student Review' : isAdvising ? stage : schedule.status,
        workflowStatus: isAdvising ? stage : schedule.status,
        complete: missing.length === 0,
        missing,
        visibleToStudent: !isDraft && (!isAdvising || !DRAFT_STAGES.includes(stage)),
        bachelorProject: schedule.bachelorProject,
        extraHours: schedule.extraHours,
        canRequestSlotChange: isAdvising && schedule.status === 'Ready for Student Review',
        canDownload: schedule.status === 'Processed',
        courses: schedule.courses.map(assignment => ({
          courseOfferingId: assignment.courseOffering._id,
          courseCode: assignment.courseOffering.course.courseCode,
          courseName: assignment.courseOffering.course.name,
          creditHours: assignment.creditHours,
        })),
        studyGroup: schedule.studyGroup,
        projectEvaluations: schedule.status === 'Processed' ? await require('../services/projectEvaluations')
          .scheduledEvaluations(student._id, schedule.courses.map(assignment => assignment.courseOffering._id)) : [],
        sessions,
        daysOff,
    },
    });
} catch (error) {
    console.error("Get weekly schedule failed:", error.name);

    return res.status(500).json({
    message: "Could not retrieve the weekly schedule",
    });
}
}

module.exports = {
  getProcessedWeeklySchedule,
};
