const mongoose = require('mongoose');
const User = require('./User');
const { emailMatchesRole } = require('../utils/emailRules');
const { STUDENT_TYPES, MAJORS, ACADEMIC_STANDINGS, ADVISING_REASONS } = require('../utils/enums');

// A Student is a User with role 'student', stored in the same `users` collection.
// fullName, email, password and isActive come from User. Workflow status is not
// stored here: it is derived from WorkflowAction (see services/workflowStatus.js).
const studentSchema = new mongoose.Schema({
  jtaAssignmentVersion: { type: Number, select: false },
  // sparse: staff users in the same collection have no studentId.
  studentId: {
    type: String,
    required: true,
    unique: true,
    sparse: true,
    trim: true,
    match: [/^\d{2}-\d{4,5}$/, 'Student ID must look like 64-12345'],
  },
  studentType: { type: String, required: true, enum: STUDENT_TYPES },
  major: { type: String, required: true, enum: MAJORS },
  currentSemester: { type: Number, required: true, min: 1 },
  // Normal students can exchange semester-10 coursework with the semester-8 project.
  bachelorSemester: { type: Number, enum: [8, 10] },
  // Every student in this system belongs to the MET faculty.
  faculty: { type: String, default: 'MET', trim: true },
  // GUC scale: 0.7 is the best grade and 5.0 the worst.
  gpa: { type: Number, min: 0.7, max: 5 },
  completedHours: { type: Number, min: 0, default: 0 },
  curriculum: { type: mongoose.Schema.Types.ObjectId, ref: 'Curriculum', default: null },
  academicStanding: {
    type: String,
    enum: ACADEMIC_STANDINGS,
    default: 'Good Academic Standing',
  },

  // The fields below apply to Advising students only.
  // The advisor is a reference to the advisor's User document, not a copy of it.
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  advisingReason: {
    type: String,
    enum: ADVISING_REASONS,
    required: function () {
      return this.studentType === 'Advising';
    },
  },
  scheduleStatus: { type: String, trim: true, default: '' },
  pendingRequestType: { type: String, trim: true, default: '' },
});

studentSchema.pre('validate', function () {
  this.role = 'student';

  if (!emailMatchesRole(this.email, 'student')) {
    this.invalidate('email', 'Student emails must end in @student.guc.edu.eg');
  }
  if (this.studentType !== 'Advising') {
    for (const field of ['advisor', 'advisingReason', 'scheduleStatus', 'pendingRequestType']) {
      if (this[field]) {
        this.invalidate(field, `${field} applies to Advising students only`);
      }
    }
  }
});

module.exports = User.discriminator('Student', studentSchema);
