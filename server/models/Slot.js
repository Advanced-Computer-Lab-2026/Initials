import mongoose from "mongoose";

const slotSchema = new mongoose.Schema(
{
    courseOffering: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "CourseOffering",
    required: true,
    },
    type: {
    type: String,
    required: true,
      // Allow both "lecture" and "Lecture" — controller lowercases.
    enum: [
        "lecture",
        "tutorial",
        "lab",
        "Lecture",
        "Tutorial",
        "Lab",
    ],
    },
    groupNumber: {
type: String,
required: true,
trim: true,
},
    day: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    room: {
type: String,
required: true,
trim: true,
},
    maxCapacity: { type: Number },
    assignedCount: { type: Number, default: 0 },
},
{ timestamps: true }
);

const Slot = mongoose.model("Slot", slotSchema);

export default Slot;