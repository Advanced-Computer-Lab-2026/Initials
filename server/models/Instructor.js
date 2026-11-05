const mongoose = require('mongoose');
const { majors } = require('../../shared/academicOptions.json');

// The teaching directory: the people a course offering and its slots can be given to.
// Every 'dr' and 'ta' account has an entry here with the same email (see services/teachingStaff.js),
// which is how a signed-in instructor or teaching assistant finds the courses they teach.
const instructorSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  // 'dr' teaches lectures; 'ta' teaches tutorials and labs.
  staffType: { type: String, enum: ['dr', 'ta'], default: 'dr' },
  courseNames: { type: [String], default: [] },
  majors: { type: [{ type: String, enum: majors }], default: [] },
}, { timestamps: true });

module.exports = mongoose.model('Instructor', instructorSchema);
