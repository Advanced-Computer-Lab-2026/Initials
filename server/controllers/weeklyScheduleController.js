import mongoose from "mongoose";
import Student from "../models/Student.js";
import StudentSchedule from "../models/StudentSchedule.js";

// Register models used by populate().
import "../models/AcademicTerm.js";
import "../models/Course.js";
import "../models/CourseOffering.js";
import "../models/Slot.js";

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

export async function getProcessedWeeklySchedule(req, res) {
try {
    const { studentId } = req.params;
    const { termId } = req.query;

    if (!validId(studentId) || !validId(termId)) {
    return res.status(400).json({
        message: "Provide valid studentId and termId values",
    });
    }

    /*
     * Authentication integration contract:
     *
     * Trusted authentication middleware must set:
     * req.user.role:
     *   "Student", "Advisor", "Coordinator", or "Administrator"
     *
     * For a student:
     * req.user.studentId:
     *   the MongoDB _id of their Student document.
     *
     * Never populate these values from request body/query parameters.
     */
    const viewer = req.user;

    if (!viewer) {
    return res.status(401).json({
        message: "Authentication required",
    });
    }

    const staffRoles = [
    "Advisor",
    "Coordinator",
    "Administrator",
    ];

    const isStudent = viewer.role === "Student";
    const isStaff = staffRoles.includes(viewer.role);

    if (!isStudent && !isStaff) {
    return res.status(403).json({
        message: "You cannot view student schedules",
    });
    }

    // Students can only request their own schedule.
    if (
    isStudent &&
    String(viewer.studentId).toLowerCase() !== studentId.toLowerCase()
    ) {
    return res.status(403).json({
        message: "You can only view your own schedule",
    });
    }

    const student = await Student.findById(studentId)
    .select("studentId fullName studentType");

    if (!student) {
    return res.status(404).json({
        message: "Student not found",
    });
    }

    /*
     * Req 31 explicitly grants Advisors/Coordinators access to
     * advising students' schedules.
     * Other access can be extended when the team agrees its policy.
     */
    if (
    ["Advisor", "Coordinator"].includes(viewer.role) &&
    student.studentType !== "Advising"
    ) {
    return res.status(403).json({
        message:
        "This endpoint permits Advisors and Coordinators to view advising students' schedules",
    });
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
        select: "code name",
        },
    })
    .populate("courses.lectureSlots")
    .populate("courses.tutorialSlots")
    .populate("courses.labSlots");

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

    const sessions = [];

    const slotFields = [
    ["lectureSlots", "Lecture"],
    ["tutorialSlots", "Tutorial"],
    ["labSlots", "Lab"],
    ];

    for (const assignment of schedule.courses) {
    const offering = assignment.courseOffering;
    const course = offering?.course;

    if (!course) {
        return res.status(409).json({
        message: "A course referenced by the schedule is unavailable",
        });
    }

    for (const [field, expectedType] of slotFields) {
        const slots = assignment[field];

        // Detect missing required sessions, including deleted references.
        const required =
        offering.requiredSessions?.[expectedType.toLowerCase()];

        if (
        !Number.isInteger(required) ||
        slots.length !== required
        ) {
        return res.status(409).json({
            message:
            "The saved schedule has missing or inconsistent sessions",
        });
        }

        for (const slot of slots) {
        if (
            !slot ||
            String(slot.type).toLowerCase() !== expectedType.toLowerCase() ||
            !DAYS.includes(slot.day) ||
            String(slot.courseOffering) !== String(offering._id)
        ) {
            return res.status(409).json({
            message: "The saved schedule contains an invalid session",
            });
        }

        sessions.push({
            id: slot._id.toString(),
            courseCode: course.code,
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
},
        status: schedule.status,
        studyGroup: schedule.studyGroup,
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