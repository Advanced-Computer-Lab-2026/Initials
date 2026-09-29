const mongoose = require("mongoose");
const ScheduleTemplate = require("../models/ScheduleTemplate");
const AcademicTerm = require("../models/AcademicTerm");
const Slot = require("../models/Slot");
require("../models/Course");

// Register the model used by populate().
require("../models/CourseOffering");

function validId(value) {
return (
    typeof value === "string" &&
    mongoose.isObjectIdOrHexString(value)
);
}

function toMinutes(time) {
const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

async function createScheduleTemplate(req, res) {
try {
    const { term, major, semester, studyGroup, slots } =
    req.body || {};

    // 1. Validate the request fields.
    if (
    !validId(term) ||
    !["CS", "DMET"].includes(major) ||
    !Number.isInteger(semester) ||
    semester < 1 ||
    typeof studyGroup !== "string" ||
    !studyGroup.trim() ||
    !Array.isArray(slots) ||
    slots.length === 0 ||
    !slots.every(validId)
    ) {
    return res.status(400).json({
        message:
        "Provide a valid term, major, semester, studyGroup and nonempty slots array",
    });
    }

    // ObjectId hex values are case-insensitive.
    const slotIds = slots.map((id) => id.toLowerCase());

    if (new Set(slotIds).size !== slotIds.length) {
    return res.status(400).json({
        message: "The same slot cannot be selected twice",
    });
    }

    // 2. Check that the academic term exists.
    const academicTerm = await AcademicTerm.findById(term);

    if (!academicTerm) {
    return res.status(404).json({
        message: "Academic term not found",
    });
    }

    // 3. Retrieve slots with their offering details.
    const selectedSlots = await Slot.find({
    _id: { $in: slotIds },
    }).populate("courseOffering");

    if (selectedSlots.length !== slotIds.length) {
    return res.status(400).json({
        message: "One or more selected slots do not exist",
    });
    }

    const offeringCounts = new Map();

    for (const slot of selectedSlots) {
    const offering = slot.courseOffering;

    if (!offering) {
        return res.status(400).json({
        message: "A selected slot has no valid course offering",
        });
    }

    if (!offering.term.equals(academicTerm._id)) {
        return res.status(400).json({
        message: "All slots must belong to the selected term",
        });
    }

    if (!offering.isPublished) {
        return res.status(400).json({
        message: "Only published course offerings can be selected",
        });
    }

    const eligible = offering.eligibleGroups.some(
        (group) =>
        group.major === major && group.semester === semester
    );

    if (!eligible) {
        return res.status(400).json({
        message:
            "A selected offering is not available for this major and semester",
        });
    }

    const offeringId = offering._id.toString();

    if (!offeringCounts.has(offeringId)) {
        offeringCounts.set(offeringId, {
        offering,
        lecture: 0,
        tutorial: 0,
        lab: 0,
        });
    }

    const counts = offeringCounts.get(offeringId);
    counts[slot.type.toLowerCase()] += 1;
    }

    // 4. Check session counts for each selected offering.
    for (const counts of offeringCounts.values()) {
    for (const type of ["lecture", "tutorial", "lab"]) {
        const required =
        counts.offering.requiredSessions[type];

        if (counts[type] !== required) {
        return res.status(400).json({
            message:
            `Offering ${counts.offering._id} requires ` +
            `${required} ${type} session(s); ` +
            `${counts[type]} selected`,
        });
        }
    }
    }

    // 5. Reject overlapping sessions.
    for (let i = 0; i < selectedSlots.length; i++) {
    for (let j = i + 1; j < selectedSlots.length; j++) {
        const first = selectedSlots[i];
        const second = selectedSlots[j];

        const overlap =
        first.day === second.day &&
        toMinutes(first.startTime) <
            toMinutes(second.endTime) &&
        toMinutes(second.startTime) <
            toMinutes(first.endTime);

        if (overlap) {
        return res.status(400).json({
            message: "Selected slots overlap",
            conflictingSlots: [
            first._id.toString(),
            second._id.toString(),
            ],
        });
        }
    }
    }

    // 6. Save only the fields we explicitly allow.
    const template = await ScheduleTemplate.create({
    term: academicTerm._id,
    major,
    semester,
    studyGroup: studyGroup.trim(),
    slots: slotIds,
    isPublished: false,
    });

    return res.status(201).json({
    message: "Schedule template created",
    template,
    });
} catch (error) {
    if (error.code === 11000) {
    return res.status(409).json({
        message:
        "A template already exists for this term, major, semester and study group",
    });
    }

    if (error.name === "ValidationError") {
    return res.status(400).json({
        message: "Template validation failed",
        errors: Object.values(error.errors).map(
        (item) => item.message
        ),
    });
    }

    console.error("Create template failed:", error.name);

    return res.status(500).json({
    message: "Could not create the schedule template",
    });
}
}
async function getScheduleTemplate(req, res) {
try {
    const { id } = req.params;

    if (!validId(id)) {
    return res.status(400).json({
        message: "Invalid schedule template ID",
    });
    }

    const template = await ScheduleTemplate.findById(id)
    .populate("term")
    .populate({
        path: "slots",
        populate: {
        path: "courseOffering",
        populate: {
            path: "course",
        },
        },
    });

    if (!template) {
    return res.status(404).json({
        message: "Schedule template not found",
    });
    }

    return res.status(200).json({
    message: "Schedule template retrieved",
    template,
    });
} catch (error) {
    console.error("Get template failed:", error.name);

    return res.status(500).json({
    message: "Could not retrieve the schedule template",
    });
}
}

module.exports = {
createScheduleTemplate,
getScheduleTemplate,
};