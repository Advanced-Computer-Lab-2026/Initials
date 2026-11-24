const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { runDeadlineReminders } = require('../services/deadlineReminders');

// Runs the deadline reminder check once, by hand.
// Usage: node seed/runReminders.js [--now 2026-11-20T10:00:00Z] [--send]
// By default NOTHING is sent: it only lists who would be reminded.
// Add --send to really create notifications and emails in the database you are connected to.
// --now pretends it is another moment, to try the 3-day and 1-day windows.
async function run() {
  const args = process.argv.slice(2);
  const send = args.includes('--send');
  const nowIndex = args.indexOf('--now');
  const now = nowIndex === -1 ? new Date() : new Date(args[nowIndex + 1]);
  if (Number.isNaN(now.getTime())) {
    console.error('--now needs a date, e.g. --now 2026-11-20T10:00:00Z');
    process.exit(1);
  }

  await connectDB();
  const result = await runDeadlineReminders({ now, dryRun: !send });
  console.log(`Checked as of ${now.toISOString()}${send ? ' (SENDING)' : ' (dry run, nothing sent)'}`);
  console.log(result);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(`Run reminders failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});