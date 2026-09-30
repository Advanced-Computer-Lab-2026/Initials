import mongoose from "mongoose";

const scheduleTemplateSchema = new mongoose.Schema(
{
    term: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Term",
    required: true,
    },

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

    studyGroup: {
    type: String,
    required: true,
    trim: true,
    },

    slots: [
    {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Slot",
        required: true,
    },
    ],

    isPublished: {
    type: Boolean,
    default: false,
    },
},
{
    timestamps: true,
}
);

// One template per term, major, semester, and study group.
scheduleTemplateSchema.index(
{
    term: 1,
    major: 1,
    semester: 1,
    studyGroup: 1,
},
{
    unique: true,
}
);

export default mongoose.model("ScheduleTemplate", scheduleTemplateSchema);