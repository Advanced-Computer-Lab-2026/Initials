import mongoose from "mongoose";

const courseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    creditHours: { type: Number, required: true },
    type: {
      type: String,
      enum: ["core", "elective", "huma"],
    },
    faculty: { type: String },
    major: { type: String },
    recommendedSemester: { type: Number },
    offeringSeason: { type: String },
    prerequisites: [{ type: String }],
  },
  { timestamps: true }
);

const Course = mongoose.model("Course", courseSchema);

export default Course;