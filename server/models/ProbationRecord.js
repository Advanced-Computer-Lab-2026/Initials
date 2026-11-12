const mongoose = require('mongoose');

// One row per student per semester term: the student's academic standing in that term.
// The Student model only holds the CURRENT standing, so this is where "was the student
// on probation last semester?" is answered (Req. 118).
const probationRecordSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    standing: { type: String, enum: ['Good Academic Standing', 'Probation'], required: true },
  },
  { timestamps: true }
);

probationRecordSchema.index({ student: 1, term: 1 }, { unique: true });

module.exports = mongoose.model('ProbationRecord', probationRecordSchema);