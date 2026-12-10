// Feature 5: one day before an evaluation's registration deadline, remind every team that
// registered but has not booked a slot yet. Runs inside the hourly reminder job
// (services/deadlineReminders.js), so it goes out within an hour of the 24-hour mark.
// Each evaluation is reminded once: the event is claimed with a conditional update first,
// so two checks (or two servers) never send it twice.

const mongoose = require('mongoose');
const EvaluationEvent = require('../models/EvaluationEvent');
const EvaluationTeam = require('../models/EvaluationTeam');
require('../models/CourseOffering'); // registered for populate
require('../models/Course');
const { notifyMany } = require('./notificationService');

const REMIND_BEFORE_MS = 24 * 60 * 60 * 1000;
const cairo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// Open evaluations whose deadline is within the next 24 hours and that were not reminded yet.
function dueFilter(now) {
  return {
    status: 'Open',
    project: null,
    unbookedReminderSentAt: null,
    registrationDeadline: { $gt: now, $lte: new Date(now.getTime() + REMIND_BEFORE_MS) },
  };
}

// Sends the reminders due now. With dryRun it only reports who would get one.
async function runEvaluationDeadlineReminders({ now = new Date(), dryRun = false } = {}) {
  const result = { evaluations: 0, teams: 0, students: 0, dryRun, details: [] };
  // Without a database connection a query would wait forever; the next hourly check tries again.
  if (mongoose.connection.readyState !== 1) return { ...result, skipped: 'database not connected' };
  const due = await EvaluationEvent.find(dueFilter(now)).populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode' } }).lean();

  for (const event of due) {
    const teams = await EvaluationTeam.find({ event: event._id, slot: null }).select('members').lean();
    const students = teams.reduce((sum, team) => sum + team.members.length, 0);
    const code = event.courseOffering?.course?.courseCode || '';
    result.details.push({ title: `${code} ${event.title}`.trim(), deadline: event.registrationDeadline, teams: teams.length, students });
    if (dryRun) { result.evaluations += 1; result.teams += teams.length; result.students += students; continue; }

    // Claim the event; if another check already did, skip it.
    const claimed = await EvaluationEvent.findOneAndUpdate({ _id: event._id, ...dueFilter(now) }, { unbookedReminderSentAt: now });
    if (!claimed) continue;
    result.evaluations += 1;
    if (!teams.length) continue;

    const title = `Reminder: ${code} ${event.title}`.trim();
    const deadline = cairo.format(event.registrationDeadline);
    for (const team of teams) {
      await notifyMany(team.members, {
        type: 'evaluation-reminder',
        title,
        message: `Your team has not booked an evaluation slot yet. Registration closes within 24 hours, on ${deadline}. After that you can no longer book.`,
        link: `/evaluations/${event._id}`,
      });
    }
    // Tell the staff member who created the evaluation what was sent.
    await notifyMany([event.createdBy], {
      type: 'evaluation-reminder',
      title: `${code}: ${event.title}`.trim(),
      message: `Automatic reminder sent to ${students} ${students === 1 ? 'student' : 'students'} in ${teams.length} ${teams.length === 1 ? 'team' : 'teams'} that have not booked. Registration closes ${deadline}.`,
      link: `/evaluations/${event._id}`,
    });
    result.teams += teams.length;
    result.students += students;
  }
  return result;
}

module.exports = { REMIND_BEFORE_MS, runEvaluationDeadlineReminders };
