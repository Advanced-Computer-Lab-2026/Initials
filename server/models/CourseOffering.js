import mongoose from "mongoose";

const eligibleGroupSchema = new mongoose.Schema(
  {
    major: { type: String, enum: ["CS", "DMET"], required: true },
    semester: { type: Number, required: true },
  },
  { _id: false }
);

const requiredSessionsSchema = new mongoose.Schema(
  {
    lecture: { type: Number, default: 1 },
    tutorial: { type: Number, default: 0 },
    lab: { type: Number, default: 0 },
  },
  { _id: false }
);

const courseOfferingSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AcademicTerm",
      required: true,
    },
    instructors: [{ type: String }],
    eligibleGroups: [eligibleGroupSchema],
    requiredSessions: {
      type: requiredSessionsSchema,
      default: () => ({}),
    },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const CourseOffering = mongoose.model(
  "CourseOffering",
  courseOfferingSchema
);

export default CourseOffering;