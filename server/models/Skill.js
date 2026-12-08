const mongoose = require('mongoose');

// A skill a student can build by taking electives, e.g. "cryptography".
// Skills come from a fixed, curated list (seedCareerPaths.js); students never type their own.
const skillSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  // A retired skill is hidden instead of deleted, so old references stay valid.
  active: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Skill', skillSchema);
