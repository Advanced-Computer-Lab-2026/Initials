const mongoose = require("mongoose");

// Minimal development model.
// Align with the catalog team's full term model during integration.
const academicTermSchema = new mongoose.Schema(
{
    academicYear: {
type: String,
    required: true,
    trim: true,
    },

    season: {
    type: String,
    enum: ["Winter", "Spring", "Summer"],
    required: true,
    },
},
{
    timestamps: true,
}
);

academicTermSchema.index(
{ academicYear: 1, season: 1 },
{ unique: true }
);

module.exports = mongoose.model(
"AcademicTerm",
academicTermSchema
);