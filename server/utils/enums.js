// Fixed value lists shared by the models, controllers and seeds.

const ROLES = ['student', 'advisor', 'coordinator', 'administrator'];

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

module.exports = { ROLES, STUDENT_TYPES, MAJORS, ACADEMIC_STANDINGS, ADVISING_REASONS };
