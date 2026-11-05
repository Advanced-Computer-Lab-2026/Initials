const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');

// Creates ONE extra Advising student for testing Part E (calendar + notifications).
// It never touches the existing seed accounts.
// Usage: node seed/createTestStudent.js <password-of-at-least-8-characters>
const TEST_STUDENT = {
  fullName: 'Part E Tester',
  email: 'parte.tester@student.guc.edu.eg',
  studentId: '99-90001',
  studentType: 'Advising',
  advisingReason: 'Unattended Courses',
  major: 'CS',
  currentSemester: 4,
};

async function run() {
  const password = process.argv[2];
  if (!password || password.length < 8) {
    console.error('Usage: node seed/createTestStudent.js <password-of-at-least-8-characters>');
    process.exit(1);
  }

  await connectDB();

  const existing = await Student.findOne({ email: TEST_STUDENT.email });
  if (existing) {
    console.log(`Already exists: ${TEST_STUDENT.email} (password unchanged)`);
  } else {
    await Student.create({ ...TEST_STUDENT, password: await bcrypt.hash(password, 10) });
    console.log(`Created ${TEST_STUDENT.email}. Log in with the password you just typed.`);
  }

  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(`Create test student failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});