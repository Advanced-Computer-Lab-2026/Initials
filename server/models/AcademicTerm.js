import mongoose from "mongoose";

const academicTermSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    startDate: { type: Date },
    endDate: { type: Date },
    teachingStart: { type: Date },
    teachingEnd: { type: Date },
    advisingDeadline: { type: Date },
    swapDeadline: { type: Date },
  },
  { timestamps: true }
);

const AcademicTerm = mongoose.model("AcademicTerm", academicTermSchema);

export default AcademicTerm;