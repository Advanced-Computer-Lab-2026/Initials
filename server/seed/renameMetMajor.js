// One-off: the admin side used to store the CS major as 'MET' (MET is the faculty).
// This renames it to 'CS' on courses, instructors and course offerings so they
// match students and schedule groups. Safe to run again.
// Run with: node seed/renameMetMajor.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Course = require('../models/Course');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');

// Replaces 'MET' inside an array field; a record that already lists 'CS' just drops 'MET'.
async function renameInArray(Model, field) {
  const added = await Model.updateMany({ [field]: 'MET' }, { $addToSet: { [field]: 'CS' } });
  await Model.updateMany({ [field]: 'MET' }, { $pull: { [field]: 'MET' } });
  return added.modifiedCount;
}

async function rename() {
  await connectDB();

  console.log(`Courses updated: ${await renameInArray(Course, 'facultyMajor')}`);
  console.log(`Instructors updated: ${await renameInArray(Instructor, 'majors')}`);

  const offerings = await CourseOffering.updateMany(
    { 'eligibleGroups.major': 'MET' },
    { $set: { 'eligibleGroups.$[group].major': 'CS' } },
    { arrayFilters: [{ 'group.major': 'MET' }] }
  );
  console.log(`Course offerings updated: ${offerings.modifiedCount}`);
}

rename()
  .catch((err) => {
    console.error('Rename failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
