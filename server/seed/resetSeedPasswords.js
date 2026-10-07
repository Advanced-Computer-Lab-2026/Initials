// Development only: sets the password of every seeded account to 1234.
// Only touches the sample emails listed in seedUsers.js and studentWorkflowSeed.js.
// Run with: node seed/resetSeedPasswords.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const dns = require('dns');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

const SEED_PASSWORD = '1234';
const SALT_ROUNDS = 10;

const SEED_EMAILS = [
  'test.student@student.guc.edu.eg',
  'test.advisor@guc.edu.eg',
  'test.coordinator@guc.edu.eg',
  'test.admin@guc.edu.eg',
  'inactive.student@student.guc.edu.eg',
  'sara.adel@guc.edu.eg',
  'ahmed.fathy@guc.edu.eg',
  'omar.hassan@student.guc.edu.eg',
  'mariam.khaled@student.guc.edu.eg',
  'youssef.ali@student.guc.edu.eg',
  'nour.ibrahim@student.guc.edu.eg',
  'karim.mostafa@student.guc.edu.eg',
  'laila.samir@student.guc.edu.eg',
];

// Same fallback as index.js: only switch to public DNS when the system DNS cannot do SRV lookups.
async function pickDnsForMongo() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || '';
  if (!uri.startsWith('mongodb+srv://')) return;

  const host = new URL(uri.replace('mongodb+srv://', 'http://')).hostname;
  try {
    await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
  } catch {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
}

async function resetPasswords() {
  await pickDnsForMongo();
  await connectDB();

  // The raw collection covers students too, whichever model they were created through.
  const users = mongoose.connection.collection(User.collection.name);
  const hash = await bcrypt.hash(SEED_PASSWORD, SALT_ROUNDS);
  const result = await users.updateMany({ email: { $in: SEED_EMAILS } }, { $set: { password: hash } });

  console.log(`Matched ${result.matchedCount} of ${SEED_EMAILS.length} seeded accounts, updated ${result.modifiedCount}.`);
  const found = await users.find({ email: { $in: SEED_EMAILS } }, { projection: { email: 1 } }).toArray();
  const missing = SEED_EMAILS.filter((email) => !found.some((user) => user.email === email));
  if (missing.length > 0) console.log('Not in the database (run the seeds first):', missing.join(', '));

  await mongoose.disconnect();
}

resetPasswords().catch(async (error) => {
  console.error('Reset failed:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});
