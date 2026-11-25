// ============================================================
// Tutorial templates (Req 28 / 29, second level).
// A template is one tutorial (e.g. tutorial 3 of group 1). Its slots are
// the group's lectures plus the tutorial's own tutorial and lab sessions.
// ============================================================

const ScheduleTemplate = require('../models/ScheduleTemplate');
const LectureGroup = require('../models/LectureGroup');
const StudentSchedule = require('../models/StudentSchedule');
require('../models/Course');
require('../models/CourseOffering');
const { groupForTutorial, parsePositiveInt, tutorialRange } = require('../utils/groupRules');
const { fail, loadSlots, validId, validateTutorialSessions } = require('../utils/scheduleValidation');

// Body: { lectureGroup, studyGroup (tutorial number), slots (tutorial + lab ids) }
// Term, major and semester always come from the group.
async function validateTemplatePayload(body) {
  const { lectureGroup, slots } = body || {};
  const tutorialNumber = parsePositiveInt(body?.studyGroup);

  if (!validId(lectureGroup)) {
    return fail(400, "Choose the lecture group this tutorial belongs to");
  }
  if (!tutorialNumber) {
    return fail(400, "The tutorial number must be a whole number of 1 or more");
  }
  if (!Array.isArray(slots)) {
    return fail(400, "slots must be an array of tutorial and lab slot IDs");
  }

  const group = await LectureGroup.findById(lectureGroup).populate({
    path: "lectureSlots",
    populate: {
      path: "courseOffering",
      populate: [
        { path: "course", select: "courseCode name creditHours lectureHours tutorialHours labHours recommendedSemester" },
        { path: "slots", select: "type groupNumber" },
      ],
    },
  });
  if (!group) return fail(404, "Lecture group not found");

  const range = tutorialRange(group.groupNumber);
  if (tutorialNumber < range.from || tutorialNumber > range.to) {
    return fail(
      400,
      `Group ${group.groupNumber} only has tutorials ${range.from} to ${range.to}`
    );
  }

  const loaded = await loadSlots(slots);
  if (loaded.error) return loaded;

  const checked = validateTutorialSessions(
    group,
    group.lectureSlots.filter(Boolean),
    tutorialNumber,
    loaded.data
  );
  if (checked.error) return checked;

  return {
    data: {
      group,
      studyGroup: String(tutorialNumber),
      slotIds: checked.data,
    },
  };
}

// ============================================================
// List templates (for the assign screen and swap checks).
// Optional filters: ?termId=&major=&semester=&isPublished=&lectureGroup=
// ============================================================
async function listScheduleTemplates(req, res) {
  try {
    const { termId, major, isPublished, lectureGroup } = req.query;
    const filter = {};

    if (termId !== undefined) {
      if (!validId(termId)) return res.status(400).json({ message: "Invalid term ID" });
      filter.term = termId;
    }
    if (major !== undefined) {
      if (!["CS", "DMET"].includes(major)) {
        return res.status(400).json({ message: "major must be CS or DMET" });
      }
      filter.major = major;
    }
    if (req.query.semester !== undefined) {
      const semester = parsePositiveInt(req.query.semester);
      if (!semester) return res.status(400).json({ message: "Invalid semester" });
      filter.semester = semester;
    }
    if (isPublished !== undefined) {
      if (!["true", "false"].includes(isPublished)) {
        return res.status(400).json({ message: "isPublished must be true or false" });
      }
      filter.isPublished = isPublished === "true";
    }
    if (lectureGroup !== undefined) {
      if (!validId(lectureGroup)) return res.status(400).json({ message: "Invalid lecture group ID" });
      filter.lectureGroup = lectureGroup;
    }

    const templates = await ScheduleTemplate.find(filter)
      .populate("term", "academicYear season")
      .populate({
        path: "slots",
        populate: { path: "courseOffering", select: "course slots", populate: { path: "course", select: "courseCode" } },
      })
      .lean();

    const result = templates
      .map((template) => {
        const codes = new Set();
        for (const slot of template.slots) {
          const code = slot?.courseOffering?.course?.courseCode;
          if (code) codes.add(code);
        }
        const tutorialNumber = parsePositiveInt(template.studyGroup);

        return {
          id: template._id,
          term: template.term
            ? { id: template.term._id, name: `${template.term.season} ${template.term.academicYear}` }
            : null,
          major: template.major,
          semester: template.semester,
          studyGroup: template.studyGroup,
          lectureGroupId: template.lectureGroup ?? null,
          groupNumber: tutorialNumber ? groupForTutorial(tutorialNumber) : null,
          isPublished: template.isPublished,
          slotCount: template.slots.length,
          courseCodes: Array.from(codes).sort(),
          updatedAt: template.updatedAt,
        };
      })
      .sort(
        (first, second) =>
          first.major.localeCompare(second.major) ||
          first.semester - second.semester ||
          first.studyGroup.localeCompare(second.studyGroup, undefined, { numeric: true })
      );

    return res.status(200).json({ message: "Schedule templates retrieved", templates: result });
  } catch (error) {
    console.error("List templates failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve schedule templates" });
  }
}

async function createScheduleTemplate(req, res) {
  try {
    const { error, data } = await validateTemplatePayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    const template = await ScheduleTemplate.create({
      term: data.group.term,
      major: data.group.major,
      semester: data.group.semester,
      lectureGroup: data.group._id,
      studyGroup: data.studyGroup,
      slots: data.slotIds,
      isPublished: false,
    });

    return res.status(201).json({ message: "Tutorial created", template });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This tutorial number already exists for this term, major and semester",
      });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Template validation failed",
        errors: Object.values(error.errors).map((item) => item.message),
      });
    }
    console.error("Create template failed:", error.name);
    return res.status(500).json({ message: "Could not create the tutorial" });
  }
}

async function updateScheduleTemplate(req, res) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: "Invalid schedule template ID" });

    const existing = await ScheduleTemplate.findById(id);
    if (!existing) return res.status(404).json({ message: "Schedule template not found" });

    if (existing.isPublished) {
      return res.status(400).json({
        message: "Published tutorials cannot be updated. Unpublish it first.",
      });
    }

    const { error, data } = await validateTemplatePayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    existing.term = data.group.term;
    existing.major = data.group.major;
    existing.semester = data.group.semester;
    existing.lectureGroup = data.group._id;
    existing.studyGroup = data.studyGroup;
    existing.slots = data.slotIds;

    const updated = await existing.save();
    return res.status(200).json({ message: "Tutorial updated", template: updated });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Another tutorial with this number already exists for this term, major and semester",
      });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Template validation failed",
        errors: Object.values(error.errors).map((item) => item.message),
      });
    }
    console.error("Update template failed:", error.name);
    return res.status(500).json({ message: "Could not update the tutorial" });
  }
}

// DELETE /api/schedule-templates/:id
// Only drafts that no student is assigned to.
async function deleteScheduleTemplate(req, res) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: "Invalid schedule template ID" });

    const template = await ScheduleTemplate.findById(id);
    if (!template) return res.status(404).json({ message: "Schedule template not found" });

    if (template.isPublished) {
      return res.status(400).json({ message: "Unpublish the tutorial before deleting it" });
    }

    const assigned = await StudentSchedule.countDocuments({ template: template._id });
    if (assigned > 0) {
      return res.status(400).json({
        message: `${assigned} student(s) are assigned to this tutorial. Reassign them first.`,
      });
    }

    await template.deleteOne();
    return res.status(200).json({ message: "Tutorial deleted" });
  } catch (error) {
    console.error("Delete template failed:", error.name);
    return res.status(500).json({ message: "Could not delete the tutorial" });
  }
}

// ============================================================
// NEW: Publish a draft template so it can be assigned to students
// ============================================================
async function publishScheduleTemplate(req, res) {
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
async function unpublishScheduleTemplate(req, res) {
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
  listScheduleTemplates,
  createScheduleTemplate,
  updateScheduleTemplate,
  deleteScheduleTemplate,
  publishScheduleTemplate,
  unpublishScheduleTemplate,
  getScheduleTemplate,
};
