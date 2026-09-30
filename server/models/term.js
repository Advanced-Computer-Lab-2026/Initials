import mongoose from "mongoose";

const termSchema = new mongoose.Schema(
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
  },
  {
    timestamps: true,
  }
);

termSchema.index(
  { academicYear: 1, season: 1 },
  { unique: true }
);

export default mongoose.model("Term", termSchema);