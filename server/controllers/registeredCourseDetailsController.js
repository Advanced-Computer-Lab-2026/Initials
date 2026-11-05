const mongoose = require('mongoose');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');

// Register models used by populate().
require('../models/Course');
require('../models/CourseOffering');
require('../models/Slot');
const { requiredSessionsOf } = require('../utils/groupRules');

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

async function getRegisteredCourseDetails(req, res) {
try {
    const { studentId, courseOfferingId } = req.params;
    const { termId } = req.query;

    // 1. Validate IDs before querying MongoDB.
    if (
    !validId(studentId) ||
    !validId(courseOfferingId) ||
    !validId(termId)
    ) {
    return res.status(400).json({
        message:
        "Provide valid studentId, courseOfferingId and termId values",
    });
    }

    // 2. req.user is the signed-in account, set by the protect middleware.
    const viewer = req.user;

    if (!viewer) {
    return res.status(401).json({
        message: "Authentication required",
    });
    }

    // Requirement 33 allows students to view their own assignments.
    if (
    viewer.role !== "student" ||
    String(viewer._id) !== studentId.toLowerCase()
    ) {
    return res.status(403).json({
        message: "You can only view your own registered course details",
    });
    }

    // 3. Check that the student exists.
    const student = await Student.findById(studentId)
    .select("studentType");

    if (!student) {
    return res.status(404).json({
        message: "Student not found",
    });
    }

    if (!["Normal", "Advising"].includes(student.studentType)) {
    return res.status(403).json({
        message: "Course details are available only to students",
    });
    }

    // 4. Retrieve the student's processed schedule and assigned slots.
    const schedule = await StudentSchedule.findOne({
    student: student._id,
    term: termId,
    status: "Processed",
    })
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
        message:
        "No processed schedule is available for this student and term",
    });
    }

    // Missing references indicate inconsistent saved data.
    if (
    schedule.courses.some(
        (assignment) => !assignment.courseOffering
    )
    ) {
    return res.status(409).json({
        message: "The saved schedule contains a missing course offering",
    });
    }

    // 5. Find the selected course inside this student's schedule.
    const matches = schedule.courses.filter(
    (assignment) =>
        assignment.courseOffering._id.toString() ===
        courseOfferingId.toLowerCase()
    );

    if (matches.length === 0) {
    return res.status(404).json({
        message: "This course is not registered in your schedule",
    });
    }

    if (matches.length > 1) {
    return res.status(409).json({
        message: "The saved schedule contains a duplicate course offering",
    });
    }

    const assignment = matches[0];
    const offering = assignment.courseOffering;
    const course = offering.course;

    if (
    !course ||
    String(offering.term) !== String(schedule.term)
    ) {
    return res.status(409).json({
        message: "The registered course has missing or inconsistent data",
    });
    }

    // 6. Validate and format each assigned session type.
    const sessionFields = [
    ["lecture", "lectureSlots"],
    ["tutorial", "tutorialSlots"],
    ["lab", "labSlots"],
    ];

    const sessions = {};

    for (const [type, field] of sessionFields) {
    const assignedSlots = assignment[field];
    const requiredCount = requiredSessionsOf(offering.slots, offering.course)[type];

    if (
        !Array.isArray(assignedSlots) ||
        !Number.isInteger(requiredCount) ||
        requiredCount < 0 ||
        assignedSlots.length !== requiredCount
    ) {
        return res.status(409).json({
        message: `The saved ${type} assignments are incomplete or inconsistent`,
        });
    }

    const seenIds = new Set();

    for (const slot of assignedSlots) {
        if (
        !slot ||
        !offering.slots.some((item) => String(item._id) === String(slot._id)) ||
        String(slot.type).toLowerCase() !== type ||
        !DAYS.includes(slot.day) ||
        typeof slot.room !== "string" ||
        !slot.room.trim() ||
        !Number.isInteger(slot.groupNumber)
        ) {
        return res.status(409).json({
            message: `The saved ${type} assignments contain an invalid slot, missing location or missing group number`,
        });
        }

        const slotId = slot._id.toString();

        if (seenIds.has(slotId)) {
        return res.status(409).json({
            message: `The saved ${type} assignments contain a duplicate slot`,
        });
        }

        seenIds.add(slotId);
    }

    sessions[type] = assignedSlots
        .map((slot) => ({
        id: slot._id.toString(),
        type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room ,
        }))
        .sort(
        (first, second) =>
            DAYS.indexOf(first.day) - DAYS.indexOf(second.day) ||
            first.startTime.localeCompare(second.startTime)
        );
    }

    // 7. Return the selected course and its assigned sessions.
    return res.status(200).json({
    message: "Registered course details retrieved",
    courseDetails: {
        scheduleId: schedule._id,
        studentId: student._id,
        termId: schedule.term,
        status: schedule.status,
        studyGroup: schedule.studyGroup,
        courseOfferingId: offering._id,
        courseId: course._id,
        courseCode: course.courseCode,
        courseName: course.name,
        creditHours: assignment.creditHours,
        sessions,
    },
    });
} catch (error) {
    console.error("Get registered course details failed:", error.name);

    return res.status(500).json({
    message: "Could not retrieve registered course details",
    });
}
}

module.exports = {
  getRegisteredCourseDetails,
};
