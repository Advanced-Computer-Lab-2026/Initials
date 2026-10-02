import mongoose from "mongoose";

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