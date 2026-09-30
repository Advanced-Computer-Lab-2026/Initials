import mongoose from "mongoose";

const courseSchema = new mongoose.Schema(
{
    code: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true,
    },

    name: {
    type: String,
    required: true,
    trim: true,
    },

    creditHours: {
    type: Number,
    required: true,
    min: 0,
    },
},
{
    timestamps: true,
}
);

export default mongoose.model("Course", courseSchema);