// ============================================================
// Validation shared by lecture groups (lectures + days off) and
// tutorial templates (tutorial + lab sessions on top of a group).
// Every function returns { error: { status, body } } or { data }.
// ============================================================

const mongoose = require('mongoose');
const { Slot } = require('../models/Slot');
require('../models/Course');
require('../models/CourseOffering');
const { findOverlap, requiredSessionsOf } = require('./groupRules');

function validId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

function fail(status, message, extra = {}) {
  return { error: { status, body: { message, ...extra } } };
}

function idOf(value) {
  return String(value?._id ?? value);
}

function slotLabel(slot) {
  const code = slot.courseOffering?.course?.courseCode ?? "A course";
  return `${code} ${String(slot.type).toLowerCase()}`;
}

// Loads slots with courseOffering -> course populated.
// Checks every id exists and none is repeated.
async function loadSlots(ids) {
  if (!Array.isArray(ids) || !ids.every(validId)) {
    return fail(400, "slots must be an array of valid slot IDs");
  }

  const clean = ids.map((id) => id.toLowerCase());
  if (new Set(clean).size !== clean.length) {
    return fail(400, "The same slot cannot be selected twice");
  }

  if (clean.length === 0) return { data: [] };

  const slots = await Slot.find({ _id: { $in: clean } }).populate({
    path: "courseOffering",
    populate: [
      { path: "course", select: "courseCode name creditHours lectureHours tutorialHours labHours recommendedSemester" },
      { path: "slots", select: "type groupNumber" },
    ],
  });

  if (slots.length !== clean.length) {
    return fail(400, "One or more selected slots do not exist");
  }

  return { data: slots };
}

// The offering must be in the term, published and open to this major/semester.
function checkOffering(slot, { term, major, semester }) {
  const offering = slot.courseOffering;

  if (!offering) {
    return fail(400, "A selected slot has no valid course offering");
  }
  if (idOf(offering.term) !== idOf(term)) {
    return fail(400, `${slotLabel(slot)} is not offered in this term`);
  }
  if (!offering.isPublished) {
    return fail(400, `${slotLabel(slot)} belongs to an unpublished course offering`);
  }
  if (offering.course?.recommendedSemester !== semester) {
    return fail(400, `${slotLabel(slot)} is not a semester ${semester} curriculum course. Group schedules only include courses from their own semester.`);
  }

  const eligible = offering.eligibleGroups.some(
    (group) => group.major === major && group.semester === semester
  );
  if (!eligible) {
    return fail(400, `${slotLabel(slot)} is not available for ${major} semester ${semester}`);
  }

  return null;
}

// Each included course must have exactly its required number of
// lecture, tutorial and lab sessions.
function checkRequiredCounts(slots, typesToCheck) {
  const counts = new Map();

  for (const slot of slots) {
    const key = idOf(slot.courseOffering);
    if (!counts.has(key)) {
      counts.set(key, { slot, lecture: 0, tutorial: 0, lab: 0 });
    }
    counts.get(key)[String(slot.type).toLowerCase()] += 1;
  }

  for (const entry of counts.values()) {
    const offering = entry.slot.courseOffering;
    for (const type of typesToCheck) {
      const required = requiredSessionsOf(offering.slots, offering.course)[type];
      if (entry[type] !== required) {
        const code = offering.course?.courseCode ?? "A course";
        return fail(
          400,
          `${code} needs ${required} ${type} session(s); ${entry[type]} selected`
        );
      }
    }
  }

  return null;
}

function checkOverlaps(slots) {
  const pair = findOverlap(slots);
  if (!pair) return null;

  const [first, second] = pair;
  return fail(
    400,
    `${slotLabel(first)} overlaps ${slotLabel(second)} on ${first.day}`,
    { conflictingSlots: [idOf(first), idOf(second)] }
  );
}

// ------------------------------------------------------------
// Lecture group: lectures only, numbered with the group number,
// none on a day off, no clashes, required lecture counts met.
// ------------------------------------------------------------
function validateGroupLectures(group, lectureSlots) {
  if (lectureSlots.length === 0) {
    return fail(400, "A group needs at least one lecture");
  }

  for (const slot of lectureSlots) {
    if (String(slot.type).toLowerCase() !== "lecture") {
      return fail(400, `${slotLabel(slot)} is not a lecture. Groups only contain lectures.`);
    }
    if (Number(slot.groupNumber) !== group.groupNumber) {
      return fail(
        400,
        `${slotLabel(slot)} belongs to group ${slot.groupNumber}, not group ${group.groupNumber}`
      );
    }
    if (group.daysOff.includes(slot.day)) {
      return fail(400, `${slotLabel(slot)} is on ${slot.day}, which is a day off for this group`);
    }

    const offeringError = checkOffering(slot, group);
    if (offeringError) return offeringError;
  }

  return (
    checkRequiredCounts(lectureSlots, ["lecture"]) ||
    checkOverlaps(lectureSlots) || { data: lectureSlots }
  );
}

// ------------------------------------------------------------
// Tutorial: the group's lectures plus this tutorial's tutorial/lab
// sessions. Returns the full combined list of slot ids.
//   group: { term, major, semester, groupNumber, daysOff }
//   lectureSlots: the group's populated lecture slots
// ------------------------------------------------------------
function validateTutorialSessions(group, lectureSlots, tutorialNumber, extraSlots) {
  const groupCheck = validateGroupLectures(group, lectureSlots);
  if (groupCheck.error) return groupCheck;
  for (const slot of extraSlots) {
    const type = String(slot.type).toLowerCase();

    if (type === "lecture") {
      return fail(
        400,
        "Lectures come from the group. Only pick tutorial and lab sessions for a tutorial."
      );
    }
    if (Number(slot.groupNumber) !== tutorialNumber) {
      return fail(
        400,
        `${slotLabel(slot)} belongs to tutorial ${slot.groupNumber}, not tutorial ${tutorialNumber}`
      );
    }
    if (group.daysOff.includes(slot.day)) {
      return fail(
        400,
        `${slotLabel(slot)} is on ${slot.day}, which is a day off for group ${group.groupNumber}`
      );
    }

    const offeringError = checkOffering(slot, group);
    if (offeringError) return offeringError;
  }

  const all = [...lectureSlots, ...extraSlots];

  if (all.length === 0) {
    return fail(400, "A tutorial needs at least one session");
  }

  return (
    checkRequiredCounts(all, ["lecture", "tutorial", "lab"]) ||
    checkOverlaps(all) || { data: all.map((slot) => idOf(slot)) }
  );
}

module.exports = {
  validId,
  fail,
  loadSlots,
  validateGroupLectures,
  validateTutorialSessions,
};
