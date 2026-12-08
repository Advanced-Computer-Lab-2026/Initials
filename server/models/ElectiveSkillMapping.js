const mongoose = require('mongoose');

// Links one existing course to the career paths and skills it supports.
// The course itself stays in the Course model; this only adds the career tags.
const electiveSkillMappingSchema = new mongoose.Schema({
  // unique: each course has at most one mapping, so the seed can upsert by course.
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, unique: true },
  careerPathIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'CareerPath' }],
  skillIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }],
}, { timestamps: true });

module.exports = mongoose.model('ElectiveSkillMapping', electiveSkillMappingSchema);
