// Runs the Req. 118 probation check once by hand.
//   node seed/runProbationCheck.js                      -> dry run: shows who WOULD be warned, writes nothing
//   node seed/runProbationCheck.js --send               -> records standings and sends the warnings
//   node seed/runProbationCheck.js --send --retry <email>
//        TEST ONLY: first deletes that student's existing probation-warning notification,
//        so the warning (and its email) can be sent again.
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { runProbationCheck } = require('../services/probationWarnings');

const args = process.argv.slice(2);
const send = args.includes('--send');
const retryIndex = args.indexOf('--retry');
const retryEmail = retryIndex >= 0 ? (args[retryIndex + 1] || '').toLowerCase() : null;

(async () => {
  await connectDB();

  if (retryIndex >= 0) {
    if (!retryEmail) throw new Error('--retry needs the student email, e.g. --retry you@student.guc.edu.eg');
    const student = await User.findOne({ email: retryEmail }).select('_id').lean();
    if (!student) throw new Error(`No user with email ${retryEmail}`);
    const { deletedCount } = await Notification.deleteMany({ recipient: student._id, type: 'PROBATION_WARNING' });
    console.log(`Deleted ${deletedCount} earlier probation warning notification(s) for ${retryEmail}.`);
  }

  const result = await runProbationCheck({ dryRun: !send });
  console.log(send ? 'SENT:' : 'DRY RUN (nothing written):', JSON.stringify(result, null, 2));
})()
  .catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());