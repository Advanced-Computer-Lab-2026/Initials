import mongoose from "mongoose";

// One TUTORIAL's standard schedule (e.g. tutorial 3 of group 1).
//   studyGroup   -> the tutorial number, as a string ("3")
//   lectureGroup -> the group it belongs to (shared lectures + days off)
//   slots        -> the FULL schedule: the group's lecture slots plus this
//                   tutorial's tutorial and lab slots
const scheduleTemplateSchema = new mongoose.Schema(
  {
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AcademicTerm",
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
    lectureGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LectureGroup",
    },
    studyGroup: {
      type: String,
      required: true,
      trim: true,
    },
    slots: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Slot",
        required: true,
      },
    ],
    isPublished: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

scheduleTemplateSchema.index(
  { term: 1, major: 1, semester: 1, studyGroup: 1 },
  { unique: true }
);

const ScheduleTemplate = mongoose.model(
  "ScheduleTemplate",
  scheduleTemplateSchema
);

export default ScheduleTemplate;
