const mongoose = require("mongoose");

const WEEKDAYS = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

const PRIORITY_KEYS = [
  "preferredDays",
  "avoidedDays",
  "preferredTimeRanges",
  "avoidedTimeRanges",
  "preferredGroups",
  "daysOff",
];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const weekdayArray = [{ type: String, enum: WEEKDAYS }];

const timeRangeSchema = new mongoose.Schema(
  {
    from: {
      type: String,
      required: true,
      match: [TIME_PATTERN, 'Time must be in "HH:MM" format'],
    },
    to: {
      type: String,
      required: true,
      match: [TIME_PATTERN, 'Time must be in "HH:MM" format'],
      validate: {
        // "HH:MM" strings with zero padding compare correctly as text
        validator: function (to) {
          return !this.from || !to || this.from < to;
        },
        message: '"from" must be earlier than "to"',
      },
    },
  },
  { _id: false }
);

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      unique: true,
    },
    preferredDays: weekdayArray,
    avoidedDays: weekdayArray,
    daysOff: weekdayArray,
    preferredTimeRanges: [timeRangeSchema],
    avoidedTimeRanges: [timeRangeSchema],
    preferredGroups: [String],
    note: { type: String, maxlength: 500 },
    priorityOrder: [{ type: String, enum: PRIORITY_KEYS }],
  },
  { timestamps: true }
);

// This rule involves two fields, so it lives on the whole schema. A validator
// attached to avoidedDays only runs when avoidedDays changes, so editing only
// preferredDays would slip through. A pre("validate") hook runs on every
// validation of the document, whichever field changed.
schedulingPreferenceSchema.pre("validate", function () {
  const conflicts = this.preferredDays.filter((day) =>
    this.avoidedDays.includes(day)
  );
  if (conflicts.length > 0) {
    this.invalidate(
      "avoidedDays",
      `A day cannot be in both preferredDays and avoidedDays: ${[
        ...new Set(conflicts),
      ].join(", ")}`
    );
  }
});

module.exports = mongoose.model("SchedulingPreference", schedulingPreferenceSchema);
