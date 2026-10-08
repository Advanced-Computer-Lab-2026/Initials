const mongoose = require('mongoose');
const { ROLES } = require('../utils/enums');

// Base model for every account. `role` says what the user is; a student also
// has the extra fields in Student.js, which extends this model.
const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ROLES,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // Advisors only: set by a coordinator adding them to or removing them from the advising system.
    inAdvisingSystem: {
      type: Boolean,
      default: false,
    },
    resetOtpHash: {
      type: String,
      select: false,
    },
    resetOtpExpires: {
      type: Date,
      select: false,
    },
    resetOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
