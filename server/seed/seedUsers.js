const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');

const SALT_ROUNDS = 10;

// Passwords are generated at run time so no password is ever stored in code.
// Students carry the extra fields the Student model requires.
const seedUsers = [
  {
    fullName: 'Test Student',
    email: 'test.student@student.guc.edu.eg',
    role: 'student',
    isActive: true,
    studentId: '64-10001',
    studentType: 'Normal',
    major: 'CS',
    currentSemester: 3,
  },
  {
    fullName: 'Test Advisor',
    email: 'test.advisor@guc.edu.eg',
    role: 'advisor',
    isActive: true,
  },
  {
    fullName: 'Test Coordinator',
    email: 'test.coordinator@guc.edu.eg',
    role: 'coordinator',
    isActive: true,
  },
  {
    fullName: 'Test Administrator',
    email: 'test.admin@guc.edu.eg',
    role: 'administrator',
    isActive: true,
  },
  {
    fullName: 'Inactive Student',
    email: 'inactive.student@student.guc.edu.eg',
    role: 'student',
    isActive: false,
    studentId: '64-10002',
    studentType: 'Normal',
    major: 'DMET',
    currentSemester: 5,
  },
];

function generatePassword() {
  return crypto.randomBytes(9).toString('base64url');
}

async function seed() {
  await connectDB();

  const created = [];

  for (const seedUser of seedUsers) {
    const existing = await User.findOne({ email: seedUser.email });
    if (existing) {
      console.log(`Skipped (already exists): ${seedUser.email}`);
      continue;
    }

    const plainPassword = generatePassword();
    const hashedPassword = await bcrypt.hash(plainPassword, SALT_ROUNDS);

    const Model = seedUser.role === 'student' ? Student : User;
    await Model.create({ ...seedUser, password: hashedPassword });
    created.push({ email: seedUser.email, role: seedUser.role, isActive: seedUser.isActive, password: plainPassword });
  }

  if (created.length > 0) {
    console.log('\nCreated users (passwords are shown only this once):');
    console.table(created);
  } else {
    console.log('\nNo new users created.');
  }

  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(`Seeding failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
