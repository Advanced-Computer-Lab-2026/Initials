const mongoose = require('mongoose');

// A career direction a student can aim for, e.g. "Cybersecurity",
// described by the skills it needs.
const careerPathSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  // New admin-created names are also unique across capitalization variants.
  nameKey: { type: String, unique: true, sparse: true, select: false },
  description: { type: String, trim: true, default: '' },
  skillIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }],
  // A retired path is hidden instead of deleted, so saved preferences stay valid.
  active: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('CareerPath', careerPathSchema);
