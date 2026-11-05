// Development-only Sprint 1 wallet data for every advising student.
// Existing wallets for advising students are replaced so this seed is safe to rerun.
// Run with: npm run seed:wallets
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');
const Wallet = require('../models/Wallet');

function buildTransactions(student, index) {
  const variation = index * 100;

  return [
    {
      type: 'credit',
      amount: 3000 + variation,
      relatedRef: `Refund request REF-${student.studentId}-01`,
      balanceAfter: 3000 + variation,
      createdAt: new Date('2026-02-10T10:00:00.000Z'),
    },
    {
      type: 'debit',
      amount: 1200,
      relatedRef: `Payment PAY-${student.studentId}-01`,
      balanceAfter: 1800 + variation,
      createdAt: new Date('2026-03-02T09:30:00.000Z'),
    },
    {
      type: 'credit',
      amount: 1750,
      relatedRef: `Refund request REF-${student.studentId}-02`,
      balanceAfter: 3550 + variation,
      createdAt: new Date('2026-04-18T12:15:00.000Z'),
    },
    {
      type: 'debit',
      amount: 950,
      relatedRef: `Payment PAY-${student.studentId}-02`,
      balanceAfter: 2600 + variation,
      createdAt: new Date('2026-05-05T08:45:00.000Z'),
    },
  ];
}

async function seedWallets() {
  const students = await Student.find({ studentType: 'Advising' })
    .sort({ studentId: 1 })
    .select('_id studentId fullName');

  if (students.length === 0) {
    console.log('No advising students found. Run the student seeds first.');
    return;
  }

  for (const [index, student] of students.entries()) {
    const transactions = buildTransactions(student, index);
    const balance = transactions.at(-1).balanceAfter;

    await Wallet.findOneAndUpdate(
      { student: student._id },
      { student: student._id, balance, transactions },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }

  console.log(`Seeded fake wallet history for ${students.length} advising students.`);
}

async function run() {
  await connectDB();
  await seedWallets();
}

if (require.main === module) {
  run()
    .catch((error) => {
      console.error(`Wallet seeding failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { buildTransactions, seedWallets };
