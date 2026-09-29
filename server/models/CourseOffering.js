const mongoose = require("mongoose");

// Development model for schedule-template testing.
// Align with the catalog team's model during integration.

const eligibleGroupSchema = new mongoose.Schema(
{
    major: {
    type: String,
    enum: ["CS", "DMET"],
    required: true,
    },

    semester: {
    type: Number,
    required: true,
    min: 1,
    validate: {
        validator: Number.isInteger,
        message: "Semester must be a whole number",
    },
    },
},
{ _id: false }
);

const sessionCount = {
type: Number,
default: 0,
min: 0,
validate: {
    validator: Number.isInteger,
    message: "Session count must be a whole number",
},
};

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

    eligibleGroups: {
    type: [eligibleGroupSchema],
    validate: {
        validator: (groups) => groups.length > 0,
        message: "At least one eligible group is required",
    },
    },

    isPublished: {
    type: Boolean,
    default: false,
    },

    requiredSessions: {
    lecture: { ...sessionCount },
    tutorial: { ...sessionCount },
    lab: { ...sessionCount },
    },
},
{
    timestamps: true,
}
);

courseOfferingSchema.index(
{ course: 1, term: 1 },
{ unique: true }
);

module.exports = mongoose.model(
"CourseOffering",
courseOfferingSchema
);