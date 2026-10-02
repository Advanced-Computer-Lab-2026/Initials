import mongoose from "mongoose";
import ScheduleTemplate from "../models/ScheduleTemplate.js";
import AcademicTerm from "../models/AcademicTerm.js";
import Slot from "../models/Slot.js";
import "../models/Course.js";
import "../models/CourseOffering.js";

function validId(value) {
  return (
    typeof value === "string" && mongoose.isObjectIdOrHexString(value)
  );
}

function toMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

async function validateTemplatePayload(body) {
  const { term, major, semester, studyGroup, slots } = body || {};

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
    return {
      error: {
        status: 400,
        body: {
          message:
            "Provide a valid term, major, semester, studyGroup and nonempty slots array",
        },
      },
    };
  }

  const slotIds = slots.map((id) => id.toLowerCase());

  if (new Set(slotIds).size !== slotIds.length) {
    return {
      error: {
        status: 400,
        body: { message: "The same slot cannot be selected twice" },
      },
    };
  }

  const academicTerm = await AcademicTerm.findById(term);
  if (!academicTerm) {
    return {
      error: {
        status: 404,
        body: { message: "Academic term not found" },
      },
    };
  }

  const selectedSlots = await Slot.find({
    _id: { $in: slotIds },
  }).populate("courseOffering");

  if (selectedSlots.length !== slotIds.length) {
    return {
      error: {
        status: 400,
        body: { message: "One or more selected slots do not exist" },
      },
    };
  }

  const offeringCounts = new Map();

  for (const slot of selectedSlots) {
    const offering = slot.courseOffering;

    if (!offering) {
      return {
        error: {
          status: 400,
          body: {
            message: "A selected slot has no valid course offering",
          },
        },
      };
    }

    if (!offering.term.equals(academicTerm._id)) {
      return {
        error: {
          status: 400,
          body: {
            message: "All slots must belong to the selected term",
          },
        },
      };
    }

    if (!offering.isPublished) {
      return {
        error: {
          status: 400,
          body: {
            message: "Only published course offerings can be selected",
          },
        },
      };
    }

    const eligible = offering.eligibleGroups.some(
      (group) => group.major === major && group.semester === semester
    );

    if (!eligible) {
      return {
        error: {
          status: 400,
          body: {
            message:
              "A selected offering is not available for this major and semester",
          },
        },
      };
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

  for (const counts of offeringCounts.values()) {
    for (const type of ["lecture", "tutorial", "lab"]) {
      const required = counts.offering.requiredSessions[type];
      if (counts[type] !== required) {
        return {
          error: {
            status: 400,
            body: {
              message:
                `Offering ${counts.offering._id} requires ` +
                `${required} ${type} session(s); ` +
                `${counts[type]} selected`,
            },
          },
        };
      }
    }
  }

  for (let i = 0; i < selectedSlots.length; i++) {
    for (let j = i + 1; j < selectedSlots.length; j++) {
      const first = selectedSlots[i];
      const second = selectedSlots[j];

      const overlap =
        first.day === second.day &&
        toMinutes(first.startTime) < toMinutes(second.endTime) &&
        toMinutes(second.startTime) < toMinutes(first.endTime);

      if (overlap) {
        return {
          error: {
            status: 400,
            body: {
              message: "Selected slots overlap",
              conflictingSlots: [
                first._id.toString(),
                second._id.toString(),
              ],
            },
          },
        };
      }
    }
  }

  return {
    data: {
      academicTerm,
      major,
      semester,
      studyGroup: studyGroup.trim(),
      slotIds,
    },
  };
}

export async function createScheduleTemplate(req, res) {
  try {
    const { error, data } = await validateTemplatePayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    const template = await ScheduleTemplate.create({
      term: data.academicTerm._id,
      major: data.major,
      semester: data.semester,
      studyGroup: data.studyGroup,
      slots: data.slotIds,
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
        errors: Object.values(error.errors).map((item) => item.message),
      });
    }

    console.error("Create template failed:", error.name);

    return res.status(500).json({
      message: "Could not create the schedule template",
    });
  }
}

export async function updateScheduleTemplate(req, res) {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        message: "Invalid schedule template ID",
      });
    }

    const existing = await ScheduleTemplate.findById(id);
    if (!existing) {
      return res.status(404).json({
        message: "Schedule template not found",
      });
    }

    if (existing.isPublished) {
      return res.status(400).json({
        message:
          "Published templates cannot be updated. Unpublish the template first.",
      });
    }

    const { error, data } = await validateTemplatePayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    existing.term = data.academicTerm._id;
    existing.major = data.major;
    existing.semester = data.semester;
    existing.studyGroup = data.studyGroup;
    existing.slots = data.slotIds;

    const updated = await existing.save();

    return res.status(200).json({
      message: "Schedule template updated",
      template: updated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "Another template already exists for this term, major, semester and study group",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Template validation failed",
        errors: Object.values(error.errors).map((item) => item.message),
      });
    }

    console.error("Update template failed:", error.name);

    return res.status(500).json({
      message: "Could not update the schedule template",
    });
  }
}

// ============================================================
// NEW: Publish a draft template so it can be assigned to students
// ============================================================
export async function publishScheduleTemplate(req, res) {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        message: "Invalid schedule template ID",
      });
    }

    const template = await ScheduleTemplate.findById(id);
    if (!template) {
      return res.status(404).json({
        message: "Schedule template not found",
      });
    }

    if (template.isPublished) {
      return res.status(400).json({
        message: "Template is already published",
      });
    }

    template.isPublished = true;
    const updated = await template.save();

    return res.status(200).json({
      message: "Schedule template published",
      template: updated,
    });
  } catch (error) {
    console.error("Publish template failed:", error.name);

    return res.status(500).json({
      message: "Could not publish the schedule template",
    });
  }
}

// ============================================================
// NEW: Unpublish a template so it can be edited again
// ============================================================
export async function unpublishScheduleTemplate(req, res) {
  try {
    const { id } = req.params;

    if (!validId(id)) {
      return res.status(400).json({
        message: "Invalid schedule template ID",
      });
    }

    const template = await ScheduleTemplate.findById(id);
    if (!template) {
      return res.status(404).json({
        message: "Schedule template not found",
      });
    }

    if (!template.isPublished) {
      return res.status(400).json({
        message: "Template is not published",
      });
    }

    template.isPublished = false;
    const updated = await template.save();

    return res.status(200).json({
      message: "Schedule template unpublished",
      template: updated,
    });
  } catch (error) {
    console.error("Unpublish template failed:", error.name);

    return res.status(500).json({
      message: "Could not unpublish the schedule template",
    });
  }
}

export async function getScheduleTemplate(req, res) {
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