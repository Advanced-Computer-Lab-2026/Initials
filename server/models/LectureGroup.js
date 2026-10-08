const mongoose = require('mongoose');
const { STUDY_DAYS } = require('../utils/groupRules');

// A lecture group (e.g. CS semester 3, group 1) in one term.
// All of its tutorials (group 1 -> tutorials 1-10) attend these
// lectures and share these days off.
const lectureGroupSchema = new mongoose.Schema(
  {
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Term",
      required: true,
    },
    major: {
      type: String,
      enum: ["CS", "DMET"],
      required: true,
    },
    semester: {
      type: Number,
      required: true,
      min: 1,
    },
    groupNumber: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "groupNumber must be a whole number",
      },
    },
    lectureSlots: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Slot",
      },
    ],
    daysOff: [
      {
        type: String,
        enum: STUDY_DAYS,
      },
    ],
  },
  { timestamps: true }
);

lectureGroupSchema.index(
  { term: 1, major: 1, semester: 1, groupNumber: 1 },
  { unique: true }
);

const LectureGroup = mongoose.model("LectureGroup", lectureGroupSchema);

module.exports = LectureGroup;
