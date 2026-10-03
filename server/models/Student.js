const mongoose = require('mongoose');
const { STUDENT_TYPES } = require('../services/workflowStatus');

const ACADEMIC_STANDINGS = ['Good Academic Standing', 'Probation'];
const ACCOUNT_STATUSES = ['active', 'inactive'];

const studentSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    gucEmail: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@([a-z0-9-]+\.)*guc\.edu\.eg$/, 'Must be a GUC email'],
    },
    studentId: { type: String, required: true, unique: true, trim: true },
    studentType: { type: String, required: true, enum: STUDENT_TYPES },
    major: { type: String, required: true, trim: true },
    currentSemester: { type: Number, required: true, min: 1 },
    // Same values as the team's other Student model, so the two stay compatible.
    academicStanding: {
      type: String,
      enum: ACADEMIC_STANDINGS,
      default: 'Good Academic Standing',
    },
    accountStatus: { type: String, enum: ACCOUNT_STATUSES, default: 'active' },
    // Only Advising Students have an assigned Advisor.
    advisor: {
      name: { type: String, trim: true },
      email: { type: String, lowercase: true, trim: true },
    },
  },
  { timestamps: true }
);

// Own collection so this model doesn't share the team's `students` collection,
// which another branch's Student model uses with different fields and indexes.
module.exports = mongoose.model('Student', studentSchema, 'workflow_students');
