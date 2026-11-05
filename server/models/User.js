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
    // Teaching assistants only: true while a coordinator has them in the advising system.
    // That is what makes a TA an advisor; switching it off never touches the account or its history.
    inAdvisingSystem: {
      type: Boolean,
      default: false,
    },
    // Password reset (requirement 2): a 6-digit one-time code is emailed and only its hash is
    // stored. All three fields are cleared as soon as the code is used.
    resetCodeHash: {
      type: String,
      select: false,
    },
    resetCodeExpires: {
      type: Date,
      select: false,
    },
    // Wrong guesses so far; the code stops working after too many.
    resetCodeAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
