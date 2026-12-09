// Req. 121: remind advisors and coordinators before the advising deadline about
// advising schedules that are still open.
//
// A schedule is "open" while the student's workflow status is anything except
// Processed (see services/workflowStatus.js). The reminder goes out once at
// 3 days and once at 1 day before Term.advisingDeadline. Each recipient gets
// one summary of open schedules; repeated checks do not duplicate it.

const { pickCurrentTerm } = require('../utils/termRules');

const DAY_MS = 24 * 60 * 60 * 1000;
const REMINDER_DAYS = [3, 1]; // remind when this many days (or fewer) are left
const CHECK_EVERY_MS = 60 * 60 * 1000; // the job runs once an hour

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' });

// Models and helpers load only when needed, so tests can pass fakes through
// `overrides` without loading the real ones.
function resolveDependencies(overrides) {
  const d = { ...overrides };
  d.Term ||= require('../models/Term');
  d.Student ||= require('../models/Student');
  d.getLatestActions ||= require('./studentWorkflow').getLatestActions;
  d.getWorkflowState ||= require('./workflowStatus').getWorkflowState;
  d.safeEmit ||= require('./notificationDispatcher').safeEmit;
  return d;
}

// Which reminder applies right now: the smallest window that still covers the time
// left (3 or 1), or null when the deadline is more than 3 days away or already past.
function reminderWindow(deadline, now = new Date()) {
  const msLeft = new Date(deadline) - now;
  if (!(msLeft > 0)) return null;
  const daysLeft = msLeft / DAY_MS;
  const covering = REMINDER_DAYS.filter((days) => daysLeft <= days);
  return covering.length ? Math.min(...covering) : null;
}

// Sends the reminders due right now. With dryRun it only reports who would get one.
async function runDeadlineReminders({ now = new Date(), dryRun = false } = {}, overrides = {}) {
  const d = resolveDependencies(overrides);

  const term = pickCurrentTerm(await d.Term.find().lean(), now);
  if (!term) return { skipped: 'no current term' };

  const window = reminderWindow(term.advisingDeadline, now);
  if (!window) return { skipped: 'not within a reminder window', deadline: term.advisingDeadline };

  const students = await d.Student.find({ studentType: 'Advising', isActive: true, advisor: { $ne: null } })
    .select('fullName advisor')
    .lean();
  const latest = await d.getLatestActions(students.map((s) => s._id), term._id);
  const open = students.filter((s) => {
    const action = latest.get(String(s._id))?.action;
    return d.getWorkflowState('Advising', action).status !== 'Processed';
  });

  const result = { deadline: term.advisingDeadline, window, openSchedules: open.length, delivered: 0, dryRun };
  if (dryRun) return { ...result, students: open.map((s) => s.fullName) };

  const deadlineText = dateFormat.format(new Date(term.advisingDeadline));
  const byAdvisor = new Map();
  for (const student of open) {
    const advisorId = String(student.advisor);
    byAdvisor.set(advisorId, (byAdvisor.get(advisorId) || 0) + 1);
  }
  const key = `${term._id}:${new Date(term.advisingDeadline).toISOString()}:${window}d`;
  for (const [advisorId, openCount] of byAdvisor) {
    const sent = await d.safeEmit('ADVISING_DEADLINE_REMINDER', {
      reminderAudience: 'advisor', advisorId, openCount,
      details: `Advising deadline: ${deadlineText}.`,
      dedupeKey: `summary:advisor:${advisorId}:${key}`,
    });
    result.delivered += sent.delivered;
  }
  if (open.length) {
    const sent = await d.safeEmit('ADVISING_DEADLINE_REMINDER', {
      reminderAudience: 'coordinator', openCount: open.length,
      details: `Advising deadline: ${deadlineText}.`,
      dedupeKey: `summary:coordinator:${key}`,
    });
    result.delivered += sent.delivered;
  }
  return result;
}

// Starts the hourly check. Returns a function that stops it, or null when switched
// off with REMINDERS_ENABLED=false (handy for local development).
function startReminderScheduler({ intervalMs = CHECK_EVERY_MS, firstRunDelayMs = 30 * 1000 } = {}) {
  if (process.env.REMINDERS_ENABLED === 'false') return null;

  let running = false;
  let firstRun = true;
  const startedAt = new Date();
  const run = async () => {
    if (running) return; // never let two checks overlap
    running = true;
    const startup = firstRun;
    firstRun = false;
    try {
      try {
        const result = await runDeadlineReminders();
        if (result.delivered) console.log(`Deadline reminders sent: ${result.delivered} (${result.window}-day reminder)`);
      } catch (error) { console.error(`Deadline reminders failed: ${error.message}`); }
      try {
        const evaluations = await require('./evaluationDeadlineReminders').runEvaluationDeadlineReminders();
        if (evaluations.students) console.log(`Evaluation booking reminders sent: ${evaluations.students} students in ${evaluations.teams} teams`);
      } catch (error) { console.error(`Evaluation booking reminders failed: ${error.message}`); }
      try {
        const probation = await require('./probationWarnings').runProbationCheck();
        if (probation.delivered) console.log(`Probation warnings sent: ${probation.delivered}`);
      } catch (error) { console.error(`Probation warnings failed: ${error.message}`); }
      if (startup) {
        try {
          const result = await require('./startupProbationEmail').sendStartupProbationEmail({ startedAt });
          if (result.sent) console.log('Startup probation test email sent.');
        } catch (error) { console.error(`Startup probation test email failed: ${error.message}`); }
      }
    } finally { running = false; }
  };

  // unref: these timers must never keep the process alive on their own.
  const first = setTimeout(run, firstRunDelayMs);
  const timer = setInterval(run, intervalMs);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

module.exports = { REMINDER_DAYS, reminderWindow, runDeadlineReminders, startReminderScheduler };
