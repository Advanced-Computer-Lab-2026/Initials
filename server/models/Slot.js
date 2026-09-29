const mongoose = require("mongoose");

// Development model for schedule-template testing.
// Align with the catalog team's model during integration.

const slotSchema = new mongoose.Schema(
{
    courseOffering: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "CourseOffering",
    required: true,
    },

    type: {
    type: String,
    enum: ["Lecture", "Tutorial", "Lab"],
    required: true,
    },

    groupNumber: {
    type: String,
    required: true,
    trim: true,
    },

    day: {
    type: String,
    enum: [
        "Saturday",
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
    ],
    required: true,
    },

    startTime: {
    type: String,
    required: true,
    match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },

    endTime: {
    type: String,
    required: true,
    match: /^([01]\d|2[0-3]):[0-5]\d$/,
    validate: {
        validator: function (value) {
        return value > this.startTime;
        },
        message: "End time must be after start time",
    },
    },

    room: {
    type: String,
    required: true,
    trim: true,
    },

    maxCapacity: {
    type: Number,
    required: true,
    min: 1,
    validate: {
        validator: Number.isInteger,
        message: "Capacity must be a whole number",
    },
    },
},
{
    timestamps: true,
}
);

module.exports = mongoose.model("Slot", slotSchema);