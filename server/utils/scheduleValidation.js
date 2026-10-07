// ============================================================
// Validation shared by lecture groups (lectures + days off) and
// tutorial templates (tutorial + lab sessions on top of a group).
// Every function returns { error: { status, body } } or { data }.
// ============================================================

import mongoose from "mongoose";
import Slot from "../models/Slot.js";
import "../models/Course.js";
import "../models/CourseOffering.js";
import { findOverlap } from "./groupRules.js";

export function validId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

export function fail(status, message, extra = {}) {
  return { error: { status, body: { message, ...extra } } };
}

function idOf(value) {
  return String(value?._id ?? value);
}

function slotLabel(slot) {
  const code = slot.courseOffering?.course?.code ?? "A course";
  return `${code} ${String(slot.type).toLowerCase()}`;
}

// Loads slots with courseOffering -> course populated.
// Checks every id exists and none is repeated.
export async function loadSlots(ids) {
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
    populate: { path: "course", select: "code name creditHours" },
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
      const required = offering.requiredSessions?.[type] ?? 0;
      if (entry[type] !== required) {
        const code = offering.course?.code ?? "A course";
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
export function validateGroupLectures(group, lectureSlots) {
  if (lectureSlots.length === 0) {
    return fail(400, "A group needs at least one lecture");
  }

  for (const slot of lectureSlots) {
    if (String(slot.type).toLowerCase() !== "lecture") {
      return fail(400, `${slotLabel(slot)} is not a lecture. Groups only contain lectures.`);
    }
    if (slot.groupNumber !== String(group.groupNumber)) {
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
export function validateTutorialSessions(group, lectureSlots, tutorialNumber, extraSlots) {
  for (const slot of extraSlots) {
    const type = String(slot.type).toLowerCase();

    if (type === "lecture") {
      return fail(
        400,
        "Lectures come from the group. Only pick tutorial and lab sessions for a tutorial."
      );
    }
    if (slot.groupNumber !== String(tutorialNumber)) {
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
