const mongoose = require('mongoose');

const requirementSchema = new mongoose.Schema({
  key: { type: String, required: true, trim: true },
  label: { type: String, required: true, trim: true },
  courseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true }],
  requiredCount: { type: Number, required: true, min: 1 },
}, { _id: false });

const curriculumSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  major: { type: String, required: true, trim: true },
  requirements: { type: [requirementSchema], default: [] },
}, { timestamps: true });

module.exports = mongoose.model('Curriculum', curriculumSchema);
