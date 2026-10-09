// Fixed value lists shared by the models, controllers and seeds.

// There is no 'advisor' role: an advisor is a 'ta' with inAdvisingSystem set (see utils/roles.js).
const ROLES = ['student', 'ta', 'dr', 'coordinator', 'administrator'];

// Normal or Advising is a type of student, not a separate model.
const STUDENT_TYPES = ['Normal', 'Advising'];

// 'Undeclared' covers advising students who have not declared CS or DMET yet.
const MAJORS = ['CS', 'DMET'];
const ACADEMIC_STANDINGS = ['Good Academic Standing', 'Probation'];

const ADVISING_REASONS = [
  'Probation',
  'More Than Two Failed Courses',
  'Unattended Courses',
  'Undeclared Major',
  'Transfer',
];

// The kinds of request an advising student can have waiting for a decision (req 52).
const PENDING_REQUEST_TYPES = [
  'Slot Change',
  'Mandatory-Course Removal',
  'Extra Hours',
  'Exit Exam',
];

module.exports = { ROLES, STUDENT_TYPES, MAJORS, ACADEMIC_STANDINGS, ADVISING_REASONS, PENDING_REQUEST_TYPES };
