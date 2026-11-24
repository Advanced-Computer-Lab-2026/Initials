// TEST ONLY: changes the email stored on the Part E test student, so notification
// emails reach a mailbox you can read.
//   node seed/setTestEmail.js <new-email>     -> e.g. your @student.guc.edu.eg address
//   node seed/setTestEmail.js --revert        -> back to parte.tester@student.guc.edu.eg
// Only the email field of that one account changes.
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');

const ORIGINAL = 'parte.tester@student.guc.edu.eg';
const STUDENT_ID = '99-90001'; // the test student made by createTestStudent.js

const args = process.argv.slice(2);
const target = args.includes('--revert') ? ORIGINAL : (args.find((a) => !a.startsWith('--')) || '').toLowerCase();

(async () => {
  if (!target) throw new Error('Give the new email, e.g. node seed/setTestEmail.js you@student.guc.edu.eg');
  if (!target.endsWith('@student.guc.edu.eg')) throw new Error('Student emails must end in @student.guc.edu.eg');

  await connectDB();
  const student = await Student.findOne({ studentId: STUDENT_ID });
  if (!student) throw new Error(`Test student ${STUDENT_ID} not found`);
  if (student.email === target) return console.log(`Already ${target}. Nothing to do.`);

  const taken = await Student.findOne({ email: target });
  if (taken) throw new Error(`${target} already belongs to ${taken.fullName} (${taken.studentId}). Nothing changed.`);

  // updateOne skips the document validators on purpose: only this one field changes.
  await Student.updateOne({ _id: student._id }, { $set: { email: target } });
  console.log(`Test student email: ${student.email} -> ${target}`);
  console.log('Log in as the tester with the NEW email (same password).');
})()
  .catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());