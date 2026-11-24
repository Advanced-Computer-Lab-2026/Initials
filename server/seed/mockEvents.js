const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { emitNotification } = require('../services/notificationDispatcher');
const { EVENTS } = require('../utils/notificationEvents');

// Fires every notification event once so the bell and emails can be tried before
// groups A-D connect their real events.
// Usage: node seed/mockEvents.js <student-email> [--email] [--only EVENT_NAME]
// Emails are NOT sent unless --email is given.
async function run() {
  const args = process.argv.slice(2);
  const studentEmail = (args.find((a) => !a.startsWith('--')) || '').trim().toLowerCase();
  const sendEmails = args.includes('--email');
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

  if (!studentEmail) {
    console.error('Usage: node seed/mockEvents.js <student-email> [--email] [--only EVENT_NAME]');
    process.exit(1);
  }

  await connectDB();
  const Student = require('../models/Student');
  const student = await Student.findOne({ email: studentEmail }).select('_id fullName studentType advisor').lean();
  if (!student) {
    console.error(`No student found with email: ${studentEmail}`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const overrides = sendEmails ? {} : { sendEmail: async () => {} };
  for (const eventType of Object.keys(EVENTS)) {
    if (only && eventType !== only) continue;
    const result = await emitNotification(
      eventType,
      { studentId: student._id, details: '(mock event)', dedupeKey: `mock:${Date.now()}` },
      overrides
    );
    console.log(`${eventType}: delivered=${result.delivered}${result.skipped ? ` (${result.skipped})` : ''}`);
  }

  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(`Mock events failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});