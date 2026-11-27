const { EVENTS } = require('../utils/notificationEvents');

// Optional evaluation setting: repeat the email for this one account on startup.
async function sendStartupProbationEmail({ startedAt = new Date(), email = process.env.PROBATION_STARTUP_TEST_EMAIL } = {}, overrides = {}) {
  if (!email) return { sent: false, reason: 'not configured' };
  const Student = overrides.Student || require('../models/Student');
  const Notification = overrides.Notification || require('../models/Notification');
  const runProbationCheck = overrides.runProbationCheck || require('./probationWarnings').runProbationCheck;
  const sendEmail = overrides.sendEmail || require('../utils/sendEmail').sendEmail;
  const student = await Student.findOne({ email: email.trim().toLowerCase(), studentType: 'Advising', isActive: true }).select('_id email').lean();
  if (!student) return { sent: false, reason: 'student not found' };
  const check = await runProbationCheck({ studentId: student._id, dryRun: true });
  if (!check.toWarn) return { sent: false, reason: 'not eligible for a probation warning' };
  const dedupeKey = `PROBATION_WARNING:${student._id}:${check.warningTerm}`;
  const warning = await Notification.findOne({ recipient: student._id, dedupeKey }).select('_id emailSentAt').lean();
  // The normal check may already have sent the first warning during this startup.
  if (!warning?.emailSentAt || new Date(warning.emailSentAt) >= startedAt) return { sent: false, reason: 'handled by the normal warning check' };
  await sendEmail({ to: student.email, subject: EVENTS.PROBATION_WARNING.title, text: EVENTS.PROBATION_WARNING.message({}) });
  await Notification.updateOne({ _id: warning._id }, { $set: { emailSentAt: new Date() } });
  return { sent: true };
}

module.exports = { sendStartupProbationEmail };
