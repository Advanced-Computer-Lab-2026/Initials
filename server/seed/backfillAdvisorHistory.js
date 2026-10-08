// One-off: students who were given an advisor before history was recorded have
// no AdvisorAssignment row. This adds the missing current row for each of them.
// Safe to run again; students that already have one are skipped.
// Run with: node seed/backfillAdvisorHistory.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');
const AdvisorAssignment = require('../models/AdvisorAssignment');

async function backfill() {
  await connectDB();

  const recorded = await AdvisorAssignment.distinct('student', { unassignedAt: null });
  const students = await Student.find({ advisor: { $ne: null }, _id: { $nin: recorded } }).select('advisor').lean();
  // The real start date is unknown, so assignedAt stays empty.
  await AdvisorAssignment.insertMany(students.map((student) => ({ student: student._id, advisor: student.advisor, assignedAt: null })));

  console.log(`Added ${students.length} missing advisor history rows`);
}

backfill()
  .catch((err) => {
    console.error('Backfill failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
