const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sendStartupProbationEmail } = require('../services/startupProbationEmail');

function setup({ eligible = true, emailSentAt = '2026-11-26T12:00:00Z' } = {}) {
  const sent = [], updated = [];
  const student = { _id: 'jana', email: 'jana.dogheim@student.guc.edu.eg' };
  return { sent, updated, overrides: {
    Student: { findOne: filter => {
      assert.deepEqual(filter, { email: student.email, studentType: 'Advising', isActive: true });
      return { select: () => ({ lean: async () => student }) };
    } },
    Notification: {
      findOne: filter => {
        assert.deepEqual(filter, { recipient: 'jana', dedupeKey: 'PROBATION_WARNING:jana:second-term' });
        return { select: () => ({ lean: async () => ({ _id: 'warning', emailSentAt }) }) };
      },
      updateOne: async (...args) => updated.push(args),
    },
    runProbationCheck: async options => {
      assert.deepEqual(options, { studentId: 'jana', dryRun: true });
      return { toWarn: eligible ? 1 : 0, warningTerm: 'second-term' };
    },
    sendEmail: async mail => sent.push(mail),
  } };
}
const options = { startedAt: new Date('2026-11-27T12:00:00Z'), email: 'jana.dogheim@student.guc.edu.eg' };

test('a new startup repeats only the configured student email and retains the existing notification', async () => {
  const { overrides, sent, updated } = setup();
  assert.equal((await sendStartupProbationEmail(options, overrides)).sent, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, options.email);
  assert.match(sent[0].text, /two consecutive semesters/);
  assert.match(sent[0].text, /termination/);
  assert.equal(updated[0][0]._id, 'warning');
});
test('normal delivery during startup does not receive a second email', async () => {
  const { overrides, sent } = setup({ emailSentAt: '2026-11-27T12:00:05Z' });
  assert.equal((await sendStartupProbationEmail(options, overrides)).sent, false);
  assert.equal(sent.length, 0);
});
test('an ineligible student or disabled evaluation setting sends nothing', async () => {
  const { overrides, sent } = setup({ eligible: false });
  assert.equal((await sendStartupProbationEmail(options, overrides)).sent, false);
  assert.equal((await sendStartupProbationEmail({ email: '' }, overrides)).sent, false);
  assert.equal(sent.length, 0);
});
test('an unsent normal warning is left to the regular retry path', async () => {
  const { overrides, sent } = setup({ emailSentAt: null });
  assert.equal((await sendStartupProbationEmail(options, overrides)).sent, false);
  assert.equal(sent.length, 0);
});
test('a mail failure does not record a successful send', async () => {
  const { overrides, updated } = setup();
  overrides.sendEmail = async () => { throw new Error('SMTP unavailable'); };
  await assert.rejects(sendStartupProbationEmail(options, overrides), /SMTP unavailable/);
  assert.equal(updated.length, 0);
});

test('the scheduler repeats the test email on startup, never on its hourly checks', async t => {
  const { startReminderScheduler } = require('../services/deadlineReminders');
  const probation = require('../services/probationWarnings');
  const startup = require('../services/startupProbationEmail');
  const Term = require('../models/Term');
  const originalEnabled = process.env.REMINDERS_ENABLED;
  process.env.REMINDERS_ENABLED = 'true';
  let first, hourly, sent = 0;
  t.mock.method(global, 'setTimeout', callback => { first = callback; return { unref() {} }; });
  t.mock.method(global, 'setInterval', callback => { hourly = callback; return { unref() {} }; });
  t.mock.method(global, 'clearTimeout', () => {});
  t.mock.method(global, 'clearInterval', () => {});
  t.mock.method(Term, 'find', () => ({ lean: async () => [] }));
  t.mock.method(probation, 'runProbationCheck', async () => ({ delivered: 0 }));
  t.mock.method(startup, 'sendStartupProbationEmail', async ({ startedAt }) => {
    assert.ok(startedAt instanceof Date);
    sent++;
    return { sent: false };
  });
  try {
    const stop = startReminderScheduler();
    await first();
    await hourly();
    await hourly();
    assert.equal(sent, 1);
    stop();
    const stopAgain = startReminderScheduler();
    await first();
    assert.equal(sent, 2);
    stopAgain();
  } finally {
    if (originalEnabled === undefined) delete process.env.REMINDERS_ENABLED;
    else process.env.REMINDERS_ENABLED = originalEnabled;
  }
});
