// Development seed for the student lists: 2 advisors, 3 Normal and 3 Advising students.
// Only touches the sample accounts below (advisors matched by email, students by studentId).
// Run with: node seed/studentWorkflowSeed.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const WorkflowAction = require('../models/WorkflowAction');
const { setStudentAdvisor } = require('../services/advisorAssignment');

const SALT_ROUNDS = 10;

const advisors = [
  { fullName: 'Dr. Sara Adel', email: 'sara.adel@guc.edu.eg' },
  { fullName: 'Dr. Ahmed Fathy', email: 'ahmed.fathy@guc.edu.eg' },
];

// `advisor` is the advisor's email; it is replaced by the advisor's _id when saving.
const samples = [
  {
    student: { fullName: 'Omar Hassan', email: 'omar.hassan@student.guc.edu.eg', studentId: '58-1001', studentType: 'Normal', major: 'CS', currentSemester: 5, academicStanding: 'Good Academic Standing' },
    actions: ['SCHEDULE_ASSIGNED'],
  },
  {
    student: { fullName: 'Mariam Khaled', email: 'mariam.khaled@student.guc.edu.eg', studentId: '58-1002', studentType: 'Normal', major: 'DMET', currentSemester: 3, academicStanding: 'Probation' },
    actions: ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED'],
  },
  {
    student: { fullName: 'Youssef Ali', email: 'youssef.ali@student.guc.edu.eg', studentId: '58-1003', studentType: 'Normal', major: 'CS', currentSemester: 7, academicStanding: 'Good Academic Standing', isActive: false },
    actions: ['SCHEDULE_ASSIGNED', 'SWAP_REQUESTED', 'SWAP_COMPLETED'],
  },
  {
    student: { fullName: 'Nour Ibrahim', email: 'nour.ibrahim@student.guc.edu.eg', studentId: '58-2001', studentType: 'Advising', major: 'CS', currentSemester: 6, academicStanding: 'Good Academic Standing', advisingReason: 'Unattended Courses', advisor: 'sara.adel@guc.edu.eg' },
    actions: [],
  },
  {
    student: { fullName: 'Karim Mostafa', email: 'karim.mostafa@student.guc.edu.eg', studentId: '58-2002', studentType: 'Advising', major: 'DMET', currentSemester: 4, academicStanding: 'Probation', advisingReason: 'Probation', advisor: 'ahmed.fathy@guc.edu.eg' },
    actions: ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'CHANGE_REQUESTED'],
  },
  {
    student: { fullName: 'Laila Samir', email: 'laila.samir@student.guc.edu.eg', studentId: '58-2003', studentType: 'Advising', major: 'CS', currentSemester: 8, academicStanding: 'Good Academic Standing', advisingReason: 'More Than Two Failed Courses', advisor: 'sara.adel@guc.edu.eg' },
    actions: ['DRAFT_SAVED', 'SENT_FOR_REVIEW', 'STUDENT_ACCEPTED', 'APPROVED', 'PAYMENT_DEFERRED'],
  },
];

// Development only: every seeded account uses this fixed password.
const SEED_PASSWORD = '1234';

async function newPassword(created, email, role) {
  const plainPassword = SEED_PASSWORD;
  created.push({ email, role, password: plainPassword });
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

async function seed() {
  await connectDB();

  const created = [];
  const advisorIdByEmail = new Map();

  for (const advisor of advisors) {
    let doc = await User.findOne({ email: advisor.email });
    if (!doc) {
      doc = await User.create({ ...advisor, role: 'advisor', password: await newPassword(created, advisor.email, 'advisor') });
    }
    // Students are assigned to these advisors below, so they must be in the advising system.
    if (!doc.inAdvisingSystem) {
      doc.inAdvisingSystem = true;
      await doc.save();
    }
    advisorIdByEmail.set(advisor.email, doc._id);
  }

  for (const { student, actions } of samples) {
    const { advisor, ...fields } = student;

    let doc = await Student.findOne({ studentId: student.studentId });
    if (doc) {
      doc.set(fields);
      await doc.save();
    } else {
      doc = await Student.create({ ...fields, password: await newPassword(created, student.email, 'student') });
    }
    // Sets Student.advisor and records the assignment in the advisor history.
    await setStudentAdvisor(doc, advisorIdByEmail.get(advisor) ?? null);

    await WorkflowAction.deleteMany({ student: doc._id });

    // Space actions an hour apart so their order is unambiguous.
    const start = Date.now() - actions.length * 60 * 60 * 1000;
    for (const [i, action] of actions.entries()) {
      await WorkflowAction.create({
        student: doc._id,
        action,
        completedAt: new Date(start + i * 60 * 60 * 1000),
      });
    }
  }

  console.log(`Seeded ${advisors.length} advisors and ${samples.length} sample students`);
  if (created.length > 0) {
    console.log('\nCreated accounts (password for all: 1234):');
    console.table(created);
  }
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
