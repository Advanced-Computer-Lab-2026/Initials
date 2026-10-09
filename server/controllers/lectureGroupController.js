// ============================================================
// Lecture groups (Req 28 / 29, first level).
// A group holds the lectures and days off that all of its tutorials
// share. Group 1 owns tutorials 1-10, group 2 owns 11-20, and so on.
// ============================================================

const LectureGroup = require('../models/LectureGroup');
const ScheduleTemplate = require('../models/ScheduleTemplate');
const Term = require('../models/Term');
const { STUDY_DAYS, TUTORIALS_PER_GROUP, parsePositiveInt, tutorialRange } = require('../utils/groupRules');
const { fail, loadSlots, validId, validateGroupLectures, validateTutorialSessions } = require('../utils/scheduleValidation');

const TYPE_ORDER = ["lecture", "tutorial", "lab"];

function byTutorialNumber(first, second) {
  return Number(first.studyGroup) - Number(second.studyGroup);
}

function tutorialSummary(template) {
  return {
    id: template._id,
    studyGroup: template.studyGroup,
    isPublished: template.isPublished,
    slotCount: template.slots.length,
  };
}

function slotSummary(slot) {
  return {
    id: slot._id,
    type: String(slot.type).toLowerCase(),
    groupNumber: String(slot.groupNumber),
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    courseOfferingId: slot.courseOffering?._id ?? null,
    courseCode: slot.courseOffering?.course?.courseCode ?? "Unknown",
    courseName: slot.courseOffering?.course?.name ?? "",
  };
}

function termSummary(term) {
  return term?._id
    ? { id: term._id, name: `${term.season} ${term.academicYear}` }
    : { id: term, name: "" };
}

const { semesterFitsSeason, seasonForSemester } = require('../utils/termRules');

async function validateGroupPayload(body) {
  const { term, major, lectureSlots } = body || {};
  const semester = parsePositiveInt(body?.semester);
  const groupNumber = parsePositiveInt(body?.groupNumber);
  const daysOff = body?.daysOff ?? [];

  if (!validId(term) || !["CS", "DMET"].includes(major) || !semester || !groupNumber) {
    return fail(400, "Provide a valid term, major, semester and group number");
  }

  if (
    !Array.isArray(daysOff) ||
    !daysOff.every((day) => STUDY_DAYS.includes(day)) ||
    new Set(daysOff).size !== daysOff.length
  ) {
    return fail(400, `daysOff must list days from ${STUDY_DAYS.join(", ")} without repeats`);
  }

  if (daysOff.length >= STUDY_DAYS.length) {
    return fail(400, "A group needs at least one study day");
  }

  const academicTerm = await Term.findById(term);
  if (!academicTerm) return fail(404, "Academic term not found");

  // Odd semesters are taught in Winter and even semesters in Spring; summer rounds take any semester.
  if (!semesterFitsSeason(semester, academicTerm.season)) {
    return fail(
      400,
      `Semester ${semester} is taught in ${seasonForSemester(semester)}, so its group cannot be created in a ${academicTerm.season} term. Choose a ${seasonForSemester(semester)} term or a summer round.`,
    );
  }

  const loaded = await loadSlots(lectureSlots);
  if (loaded.error) return loaded;

  const group = { term: academicTerm._id, major, semester, groupNumber, daysOff };
  const checked = validateGroupLectures(group, loaded.data);
  if (checked.error) return checked;

  return { data: { ...group, lectureSlots: loaded.data } };
}

// GET /api/lecture-groups?termId=&major=&semester=
async function listLectureGroups(req, res) {
  try {
    const { termId, major } = req.query;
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

    const groups = await LectureGroup.find(filter)
      .populate("term", "academicYear season")
      .populate({
        path: "lectureSlots",
        populate: { path: "courseOffering", select: "course slots", populate: { path: "course", select: "courseCode" } },
      })
      .sort({ major: 1, semester: 1, groupNumber: 1 })
      .lean();

    const templates = await ScheduleTemplate.find({
      lectureGroup: { $in: groups.map((group) => group._id) },
    })
      .select("lectureGroup studyGroup isPublished slots")
      .lean();

    const result = groups.map((group) => {
      const codes = new Set(
        group.lectureSlots.map((slot) => slot?.courseOffering?.course?.courseCode).filter(Boolean)
      );

      return {
        id: group._id,
        term: termSummary(group.term),
        major: group.major,
        semester: group.semester,
        groupNumber: group.groupNumber,
        tutorialRange: tutorialRange(group.groupNumber),
        daysOff: group.daysOff,
        lectureCount: group.lectureSlots.length,
        courseCodes: Array.from(codes).sort(),
        tutorials: templates
          .filter((template) => String(template.lectureGroup) === String(group._id))
          .sort(byTutorialNumber)
          .map(tutorialSummary),
      };
    });

    return res.status(200).json({
      message: "Lecture groups retrieved",
      tutorialsPerGroup: TUTORIALS_PER_GROUP,
      groups: result,
    });
  } catch (error) {
    console.error("List lecture groups failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve lecture groups" });
  }
}

// GET /api/lecture-groups/:id
async function getLectureGroup(req, res) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: "Invalid lecture group ID" });

    const group = await LectureGroup.findById(id)
      .populate("term", "academicYear season")
      .populate({
        path: "lectureSlots",
        populate: { path: "courseOffering", populate: { path: "course", select: "courseCode name" } },
      })
      .lean();

    if (!group) return res.status(404).json({ message: "Lecture group not found" });

    const templates = await ScheduleTemplate.find({ lectureGroup: group._id })
      .select("studyGroup isPublished slots")
      .lean();

    const lectureSlots = group.lectureSlots
      .filter(Boolean)
      .map(slotSummary)
      .sort((first, second) => TYPE_ORDER.indexOf(first.type) - TYPE_ORDER.indexOf(second.type));

    return res.status(200).json({
      message: "Lecture group retrieved",
      group: {
        id: group._id,
        term: termSummary(group.term),
        major: group.major,
        semester: group.semester,
        groupNumber: group.groupNumber,
        tutorialRange: tutorialRange(group.groupNumber),
        daysOff: group.daysOff,
        lectureSlots,
        tutorials: templates.sort(byTutorialNumber).map(tutorialSummary),
      },
    });
  } catch (error) {
    console.error("Get lecture group failed:", error.name);
    return res.status(500).json({ message: "Could not retrieve the lecture group" });
  }
}

// POST /api/lecture-groups
async function createLectureGroup(req, res) {
  try {
    const { error, data } = await validateGroupPayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    const group = await LectureGroup.create({
      ...data,
      lectureSlots: data.lectureSlots.map((slot) => slot._id),
    });

    return res.status(201).json({ message: "Lecture group created", group });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This group number already exists for this term, major and semester",
      });
    }
    console.error("Create lecture group failed:", error.name);
    return res.status(500).json({ message: "Could not create the lecture group" });
  }
}

// PUT /api/lecture-groups/:id
// Changing a group re-checks every tutorial in it, because they all
// inherit its lectures and days off.
async function updateLectureGroup(req, res) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: "Invalid lecture group ID" });

    const existing = await LectureGroup.findById(id);
    if (!existing) return res.status(404).json({ message: "Lecture group not found" });

    const tutorials = await ScheduleTemplate.find({ lectureGroup: existing._id });

    if (tutorials.some((tutorial) => tutorial.isPublished)) {
      return res.status(400).json({
        message: "Unpublish every tutorial in this group before changing the group",
      });
    }

    const { error, data } = await validateGroupPayload(req.body);
    if (error) return res.status(error.status).json(error.body);

    const identityChanged =
      String(data.term) !== String(existing.term) ||
      data.major !== existing.major ||
      data.semester !== existing.semester ||
      data.groupNumber !== existing.groupNumber;

    if (tutorials.length > 0 && identityChanged) {
      return res.status(400).json({
        message:
          "This group already has tutorials, so its term, major, semester and group number can't change. Only lectures and days off can.",
      });
    }

    // Re-check each tutorial against the new lectures and days off.
    const oldLectureIds = new Set(existing.lectureSlots.map(String));
    const updates = [];

    for (const tutorial of tutorials) {
      const ownIds = tutorial.slots.map(String).filter((slotId) => !oldLectureIds.has(slotId));
      const loaded = await loadSlots(ownIds);
      if (loaded.error) return res.status(loaded.error.status).json(loaded.error.body);

      const checked = validateTutorialSessions(
        data,
        data.lectureSlots,
        Number(tutorial.studyGroup),
        loaded.data
      );

      if (checked.error) {
        return res.status(400).json({
          message: `This change would break tutorial ${tutorial.studyGroup}: ${checked.error.body.message}`,
        });
      }

      updates.push({ tutorial, slots: checked.data });
    }

    existing.term = data.term;
    existing.major = data.major;
    existing.semester = data.semester;
    existing.groupNumber = data.groupNumber;
    existing.daysOff = data.daysOff;
    existing.lectureSlots = data.lectureSlots.map((slot) => slot._id);
    const updated = await existing.save();

    for (const { tutorial, slots } of updates) {
      tutorial.slots = slots;
      await tutorial.save();
    }

    return res.status(200).json({
      message: `Lecture group updated${updates.length ? ` along with ${updates.length} tutorial(s)` : ""}`,
      group: updated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Another group with this number already exists for this term, major and semester",
      });
    }
    console.error("Update lecture group failed:", error.name);
    return res.status(500).json({ message: "Could not update the lecture group" });
  }
}

// DELETE /api/lecture-groups/:id  (only when it has no tutorials)
async function deleteLectureGroup(req, res) {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: "Invalid lecture group ID" });

    const tutorialCount = await ScheduleTemplate.countDocuments({ lectureGroup: id });
    if (tutorialCount > 0) {
      return res.status(400).json({
        message: "Delete or move this group's tutorials before deleting the group",
      });
    }

    const deleted = await LectureGroup.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ message: "Lecture group not found" });

    return res.status(200).json({ message: "Lecture group deleted" });
  } catch (error) {
    console.error("Delete lecture group failed:", error.name);
    return res.status(500).json({ message: "Could not delete the lecture group" });
  }
}

module.exports = {
  listLectureGroups,
  getLectureGroup,
  createLectureGroup,
  updateLectureGroup,
  deleteLectureGroup,
};
