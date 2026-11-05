const mongoose = require("mongoose");
const SchedulingPreference = require("../models/SchedulingPreference");
const Term = require('../models/Term');
const { isAdvisor } = require('../utils/roles');

// The only fields a client is allowed to send. Anything else in the request
// body (including a student id) is ignored.
const EDITABLE_FIELDS = [
  "preferredDays",
  "avoidedDays",
  "daysOff",
  "preferredTimeRanges",
  "avoidedTimeRanges",
  "preferredGroups",
  "note",
  "priorityOrder",
];

// Adjust this if the role names differ (for example "advisingStudent").
function isAdvisingStudent(user) {
  return Boolean(user) && user.role === "student" && user.studentType === 'Advising';
}

// An advisor is a teaching assistant who is in the advising system.
function isAdvisorOrCoordinator(user) {
  return (
    Boolean(user) && (user.role === "coordinator" || isAdvisor(user))
  );
}

async function getMyPreferences(req, res) {
  try {
    const preferences = await SchedulingPreference.findOne({
      student: req.user._id,
    });
    // No document yet is a normal case, not an error.
    return res.status(200).json({ preferences: preferences || null });
  } catch (err) {
    return res.status(500).json({ message: "Could not load preferences" });
  }
}

async function saveMyPreferences(req, res) {
  if (!isAdvisingStudent(req.user)) {
    return res
      .status(403)
      .json({ message: "Only advising students can save scheduling preferences" });
  }

  const activeTerm = await Term.findOne({ advisingDeadline: { $gte: new Date() } }).sort({ advisingDeadline: 1 }).lean();
  if (!activeTerm) {
    return res.status(403).json({
      message: "The advising deadline has passed, preferences can no longer be changed",
    });
  }

  try {
    // Always the logged-in student, never an id taken from the request body.
    let preferences = await SchedulingPreference.findOne({
      student: req.user._id,
    });
    if (!preferences) {
      preferences = new SchedulingPreference({ student: req.user._id });
    }

    const body = req.body || {};
    for (const field of EDITABLE_FIELDS) {
      if (body[field] !== undefined) {
        preferences.set(field, body[field]);
      }
    }

    // .save() (not findOneAndUpdate) so the model's validation always runs.
    const saved = await preferences.save();
    return res.status(200).json({ preferences: saved });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({
        message: "Invalid preferences",
        errors: Object.values(err.errors).map((e) => e.message),
      });
    }
    return res.status(500).json({ message: "Could not save preferences" });
  }
}

// Lets an advisor or coordinator read one student's saved preferences.
async function getStudentPreferences(req, res) {
  if (!isAdvisorOrCoordinator(req.user)) {
    return res.status(403).json({
      message: "Only advisors and coordinators can view a student's preferences",
    });
  }

  const { studentId } = req.params;
  // Accepts only a real 24-character hex id (an ObjectId).
  if (!mongoose.isObjectIdOrHexString(studentId)) {
    return res.status(400).json({ message: "Invalid student id" });
  }

  try {
    const preferences = await SchedulingPreference.findOne({
      student: studentId,
    });
    // No document yet is a normal case, not an error.
    return res.status(200).json({ preferences: preferences || null });
  } catch (err) {
    return res.status(500).json({ message: "Could not load preferences" });
  }
}

module.exports = { getMyPreferences, saveMyPreferences, getStudentPreferences };
