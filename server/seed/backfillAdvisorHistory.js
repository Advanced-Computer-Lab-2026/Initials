// One-off, for data created before advisor history and the advising system existed.
// 1. Students who already have an advisor get their missing current AdvisorAssignment row.
// 2. Advisors who already have students are marked as in the advising system.
// Safe to run again; records that are already correct are skipped.
// Run with: node seed/backfillAdvisorHistory.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const AdvisorAssignment = require('../models/AdvisorAssignment');

async function backfill() {
  await connectDB();

  const recorded = await AdvisorAssignment.distinct('student', { unassignedAt: null });
  const students = await Student.find({ advisor: { $ne: null }, _id: { $nin: recorded } }).select('advisor').lean();
  // The real start date is unknown, so assignedAt stays empty.
  await AdvisorAssignment.insertMany(students.map((student) => ({ student: student._id, advisor: student.advisor, assignedAt: null })));
  console.log(`Added ${students.length} missing advisor history rows`);

  const withStudents = await Student.distinct('advisor', { advisor: { $ne: null } });
  const marked = await User.updateMany(
    { _id: { $in: withStudents }, role: 'advisor', inAdvisingSystem: { $ne: true } },
    { $set: { inAdvisingSystem: true } }
  );
  console.log(`Marked ${marked.modifiedCount} advisors with students as in the advising system`);
}

backfill()
  .catch((err) => {
    console.error('Backfill failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
