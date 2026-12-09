const mongoose = require('mongoose');

// A skill a student can build by taking electives, e.g. "cryptography".
// Administrators maintain the curated list; students select its active entries.
const skillSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  nameKey: { type: String, unique: true, sparse: true, select: false },
  // A retired skill is hidden instead of deleted, so old references stay valid.
  active: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Skill', skillSchema);
