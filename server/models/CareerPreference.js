const mongoose = require('mongoose');

// The career path and skills a student last saved on the Career Path page.
const careerPreferenceSchema = new mongoose.Schema({
  // unique: one saved preference per student, so saving again replaces it.
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  careerPath: { type: mongoose.Schema.Types.ObjectId, ref: 'CareerPath' },
  selectedSkillIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }],
}, { timestamps: true });

module.exports = mongoose.model('CareerPreference', careerPreferenceSchema);
