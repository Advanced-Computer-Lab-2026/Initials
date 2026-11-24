// TEST ONLY: makes one student look like they were on probation last semester too,
// so the Req. 118 warning can be tried.
//   node seed/seedProbationHistory.js                    -> parte.tester@student.guc.edu.eg
//   node seed/seedProbationHistory.js <email>
//   node seed/seedProbationHistory.js --remove           -> undo (deletes the test records)
// It sets that one student's standing to Probation and adds a Probation record for the
// previous semester term. It never creates or changes terms.
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Student = require('../models/Student');
const Term = require('../models/Term');
const ProbationRecord = require('../models/ProbationRecord');
const { pickCurrentTerm } = require('../utils/termRules');
const { previousSemesterTerm } = require('../services/probationWarnings');

const args = process.argv.slice(2);
const email = (args.find((a) => !a.startsWith('--')) || 'parte.tester@student.guc.edu.eg').toLowerCase();

(async () => {
  await connectDB();
  const student = await Student.findOne({ email });
  if (!student) throw new Error(`No student with email ${email}`);

  if (args.includes('--remove')) {
    const { deletedCount } = await ProbationRecord.deleteMany({ student: student._id });
    await Student.updateOne({ _id: student._id }, { academicStanding: 'Good Academic Standing' });
    console.log(`Removed ${deletedCount} record(s); standing set back to Good Academic Standing.`);
    return;
  }

  const terms = await Term.find().lean();
  const current = pickCurrentTerm(terms);
  const previous = current && previousSemesterTerm(terms, current);
  if (!previous) {
    console.log('There is no earlier Winter/Spring term in the database, so history cannot be faked.');
    console.log(`Terms found: ${terms.map((t) => `${t.season} ${t.academicYear}`).join(', ') || 'none'}`);
    return;
  }

  await Student.updateOne({ _id: student._id }, { academicStanding: 'Probation' });
  await ProbationRecord.updateOne({ student: student._id, term: previous._id }, { $set: { standing: 'Probation' } }, { upsert: true });
  console.log(`${student.fullName}: Probation now, and Probation in ${previous.season} ${previous.academicYear}.`);
})()
  .catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());