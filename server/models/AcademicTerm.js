import mongoose from "mongoose";

const academicTermSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: true,
      trim: true,
    },

    season: {
      type: String,
      enum: ["Winter", "Spring", "Summer"],
      required: true,
    },

    startDate: { type: Date },
    endDate: { type: Date },
    teachingStart: { type: Date },
    teachingEnd: { type: Date },
    advisingDeadline: { type: Date },
    swapDeadline: { type: Date },
  },
  {
    timestamps: true,
  }
);

// The combination must be unique.
academicTermSchema.index(
  { academicYear: 1, season: 1 },
  { unique: true }
);

export default mongoose.model("AcademicTerm", academicTermSchema);