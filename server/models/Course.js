const mongoose = require("mongoose");

// Minimal development model for testing schedule templates.
// Align with the catalog team's model during integration.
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

module.exports = mongoose.model("Course", courseSchema);