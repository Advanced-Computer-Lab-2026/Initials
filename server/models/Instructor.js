const mongoose = require('mongoose');
const { majors } = require('../../shared/academicOptions.json');

// Teaching staff have their own collection; they are not login accounts.
const instructorSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  courseNames: { type: [String], required: true, validate: (values) => values.length > 0 },
  majors: { type: [{ type: String, enum: majors }], required: true, validate: (values) => values.length > 0 },
}, { timestamps: true });

module.exports = mongoose.model('Instructor', instructorSchema);
