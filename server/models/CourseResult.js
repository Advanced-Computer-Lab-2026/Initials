const mongoose = require('mongoose');

const courseResultSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
  attemptNumber: { type: Number, required: true, min: 1 },
  examType: { type: String, enum: ['regular', 'first-makeup', 'second-makeup'], required: true },
  finalGrade: { type: mongoose.Schema.Types.Mixed, default: null },
  outcome: { type: String, enum: ['passed', 'failed', 'incomplete', 'withdrawn', 'exempt'], required: true },
  countsTowardCompletion: { type: Boolean, required: true, default: false },
}, { timestamps: true });

courseResultSchema.index({ student: 1, course: 1, term: 1, attemptNumber: 1, examType: 1 }, { unique: true });
module.exports = mongoose.model('CourseResult', courseResultSchema);
