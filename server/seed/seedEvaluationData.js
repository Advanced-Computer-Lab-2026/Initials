// Loads the accounts the evaluation asks for: 10 advising students (with GPA, faculty,
// major, standing, semester and enrollment status), and enough advisors, coordinators and
// administrators to reach 5, 1 and 1. Names are generated; every password is 1234.
// Accounts that already exist are left as they are, so it is safe to run again.
// Run with: node seed/seedEvaluationData.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const { setStudentAdvisor } = require('../services/advisorAssignment');

const SALT_ROUNDS = 10;
// Development only: every seeded account uses this fixed password.
const SEED_PASSWORD = '1234';

const REQUIRED = { advisor: 5, coordinator: 1, administrator: 1 };

// Used in order until each role reaches its required number.
const STAFF = {
  advisor: [
    { fullName: 'Dr. Hala Mansour', email: 'hala.mansour@guc.edu.eg' },
    { fullName: 'Dr. Tamer Fouad', email: 'tamer.fouad@guc.edu.eg' },
    { fullName: 'Dr. Dina Sherif', email: 'dina.sherif@guc.edu.eg' },
    { fullName: 'Dr. Khaled Zaki', email: 'khaled.zaki@guc.edu.eg' },
    { fullName: 'Dr. Rania Helmy', email: 'rania.helmy@guc.edu.eg' },
  ],
  coordinator: [{ fullName: 'Dr. Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg' }],
  administrator: [{ fullName: 'Hossam Elsayed', email: 'hossam.elsayed@guc.edu.eg' }],
};

// isActive is the enrollment status; currentSemester is the study group.
const ADVISING_STUDENTS = [
  { fullName: 'Yara Mahmoud', studentId: '61-1001', major: 'CS', currentSemester: 3, gpa: 3.4, academicStanding: 'Probation', advisingReason: 'Probation' },
  { fullName: 'Mostafa Adel', studentId: '61-1002', major: 'CS', currentSemester: 5, gpa: 2.6, academicStanding: 'Good Academic Standing', advisingReason: 'More Than Two Failed Courses' },
  { fullName: 'Salma Tarek', studentId: '61-1003', major: 'DMET', currentSemester: 4, gpa: 2.1, academicStanding: 'Good Academic Standing', advisingReason: 'Unattended Courses' },
  { fullName: 'Hassan Nabil', studentId: '61-1004', major: 'CS', currentSemester: 7, gpa: 3.7, academicStanding: 'Probation', advisingReason: 'Probation' },
  { fullName: 'Farida Sameh', studentId: '61-1005', major: 'DMET', currentSemester: 6, gpa: 1.9, academicStanding: 'Good Academic Standing', advisingReason: 'Transfer' },
  { fullName: 'Ali Wael', studentId: '61-1006', major: 'CS', currentSemester: 2, gpa: 2.9, academicStanding: 'Good Academic Standing', advisingReason: 'Undeclared Major' },
  { fullName: 'Nada Hesham', studentId: '61-1007', major: 'DMET', currentSemester: 9, gpa: 2.4, academicStanding: 'Good Academic Standing', advisingReason: 'Unattended Courses' },
  { fullName: 'Ziad Ashraf', studentId: '61-1008', major: 'CS', currentSemester: 10, gpa: 3.2, academicStanding: 'Probation', advisingReason: 'More Than Two Failed Courses' },
  { fullName: 'Malak Ehab', studentId: '61-1009', major: 'DMET', currentSemester: 1, gpa: 2.7, academicStanding: 'Good Academic Standing', advisingReason: 'Transfer', isActive: false },
  { fullName: 'Seif Ramy', studentId: '61-1010', major: 'CS', currentSemester: 6, gpa: 3.9, academicStanding: 'Probation', advisingReason: 'Probation', isActive: false },
];

const studentEmail = (fullName) => `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`;

async function seed() {
  await connectDB();

  const password = await bcrypt.hash(SEED_PASSWORD, SALT_ROUNDS);
  const created = [];

  for (const [role, required] of Object.entries(REQUIRED)) {
    let missing = required - (await User.countDocuments({ role }));
    for (const account of STAFF[role]) {
      if (missing <= 0) break;
      if (await User.exists({ email: account.email })) continue;
      // New advisors join the advising system so students can be assigned to them.
      await User.create({ ...account, role, password, isActive: true, inAdvisingSystem: role === 'advisor' });
      created.push({ role, name: account.fullName, email: account.email });
      missing -= 1;
    }
  }

  // Spread the new students over the advisors who are in the advising system.
  const advisors = await User.find({ role: 'advisor', isActive: true, inAdvisingSystem: true }).sort({ email: 1 });

  for (const [index, { isActive = true, ...fields }] of ADVISING_STUDENTS.entries()) {
    if (await Student.exists({ studentId: fields.studentId })) continue;
    const email = studentEmail(fields.fullName);
    const student = await Student.create({ ...fields, email, password, isActive, studentType: 'Advising', faculty: 'MET' });
    if (advisors.length > 0) await setStudentAdvisor(student, advisors[index % advisors.length]._id);
    created.push({ role: 'advising student', name: fields.fullName, email });
  }

  if (created.length > 0) {
    console.log(`Created ${created.length} accounts (password for all: ${SEED_PASSWORD}):`);
    console.table(created);
  } else {
    console.log('Nothing to add: the required accounts already exist.');
  }

  const counts = await Promise.all([
    Student.countDocuments({ studentType: 'Advising' }),
    ...Object.keys(REQUIRED).map((role) => User.countDocuments({ role })),
  ]);
  console.log(`Totals: ${counts[0]} advising students, ${counts[1]} advisors, ${counts[2]} coordinators, ${counts[3]} administrators`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
