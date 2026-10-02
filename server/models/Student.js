// ============================================================
// ⚠️  TEMPORARY PLACEHOLDER MODEL — SCHEDULE RENDERING TEAM  ⚠️
// ============================================================
//
// This is a MINIMAL Student model used ONLY for developing
// Requirements 30, 31, 32, 33, 34, and 49.
//
// It will be REPLACED by the Auth team's final User/Student model.
//
// --- When the Auth team's model is ready: ---
//   1. Confirm their model has: studentId, fullName, email,
//      major, currentSemester, studentType, accountStatus
//   2. Delete this file: rm server/models/Student.js
//   3. Change imports in your controllers to point to their model
//      e.g., import Student from "../models/User.js";
//   4. Re-run seed data so students exist in the DB
//
// DO NOT extend this model with fields you don't actually need.
// Keep it as small as possible so the swap is trivial.
// ============================================================

import mongoose from "mongoose";

const studentSchema = new mongoose.Schema(
  {
    studentId: { type: String, required: true, unique: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    studentType: {
      type: String,
      enum: ["Normal", "Advising"],
      default: "Normal",
    },
    major: {
      type: String,
      enum: ["CS", "DMET"],
      required: true,
    },
    currentSemester: { type: Number, required: true },
    academicStanding: {
      type: String,
      enum: ["Good Academic Standing", "Probation"],
      default: "Good Academic Standing",
    },
    accountStatus: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  { timestamps: true }
);

const Student = mongoose.model("Student", studentSchema);

export default Student;