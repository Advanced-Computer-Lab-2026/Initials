// Development only: gives the teaching staff sign-in accounts.
//   - every instructor in the teaching directory who has no account gets a 'dr' account
//   - a few teaching assistants are added so tutorials and labs have someone to teach them
// Existing accounts are never changed. Every new account uses the password 1234.
// Run with: node seed/seedTeachingAccounts.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Instructor = require('../models/Instructor');
const { seedInstructors } = require('./seedInstructors');
const { migrateStaffRoles, syncTeachingDirectory } = require('../services/teachingStaff');

const SEED_PASSWORD = '1234';

// Not advisors until a coordinator adds them on the Advisors page.
const TEACHING_ASSISTANTS = [
  { fullName: 'Test TA', email: 'test.ta@guc.edu.eg' },
  { fullName: 'Nadine Farouk', email: 'nadine.farouk@guc.edu.eg' },
  { fullName: 'Hussein Magdy', email: 'hussein.magdy@guc.edu.eg' },
  { fullName: 'Rana Sherif', email: 'rana.sherif@guc.edu.eg' },
];

async function seedTeachingAccounts() {
  await connectDB();
  await seedInstructors();
  const moved = await migrateStaffRoles();

  const password = await bcrypt.hash(SEED_PASSWORD, 10);
  const created = [];

  const directory = await Instructor.find({ staffType: 'dr' }).select('fullName email').lean();
  for (const person of directory) {
    if (await User.exists({ email: person.email })) continue;
    await User.create({ fullName: person.fullName, email: person.email, role: 'dr', password, isActive: true });
    created.push({ role: 'dr', email: person.email });
  }

  for (const person of TEACHING_ASSISTANTS) {
    if (await User.exists({ email: person.email })) continue;
    await User.create({ ...person, role: 'ta', password, isActive: true, inAdvisingSystem: false });
    created.push({ role: 'ta', email: person.email });
  }

  const synced = await syncTeachingDirectory();

  console.log(`Accounts moved from the old advisor role to ta: ${moved.usersUpdated}`);
  console.log(`Accounts created (password ${SEED_PASSWORD}): ${created.length}`);
  for (const account of created) console.log(`  ${account.role}  ${account.email}`);
  console.log(`Teaching directory entries in step with accounts: ${synced}`);
}

seedTeachingAccounts()
  .catch((error) => {
    console.error(`Seeding teaching accounts failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
