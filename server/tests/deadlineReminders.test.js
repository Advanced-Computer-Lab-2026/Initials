const test = require('node:test');
const assert = require('node:assert/strict');
const { reminderWindow, runDeadlineReminders, startReminderScheduler } = require('../services/deadlineReminders');
const { getWorkflowState } = require('../services/workflowStatus');

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-11-20T09:00:00Z');
const deadline = (days) => new Date(now.getTime() + days * DAY);

function makeFakes({ terms, students = [], latest = {} }) {
  const calls = { emits: [], studentFilter: null };
  return {
    calls,
    overrides: {
      Term: { find: () => ({ lean: async () => terms }) },
      Student: {
        find: (filter) => {
          calls.studentFilter = filter;
          return { select: () => ({ lean: async () => students }) };
        },
      },
      getLatestActions: async () => new Map(Object.entries(latest).map(([id, action]) => [id, { action }])),
      getWorkflowState,
      safeEmit: async (type, payload) => {
        calls.emits.push({ type, payload });
        return { delivered: payload.reminderAudience === 'coordinator' ? 2 : 1 };
      },
    },
  };
}
const term = (days) => ({ _id: 't1', isCurrent: true, advisingDeadline: deadline(days) });
const students = [
  { _id: 's1', fullName: 'Open Draft', advisor: 'a1' },
  { _id: 's2', fullName: 'Processed One', advisor: 'a1' },
  { _id: 's3', fullName: 'Not Started', advisor: 'a1' },
  { _id: 's4', fullName: 'Reopened One', advisor: 'a2' },
];
const latest = { s1: 'DRAFT_SAVED', s2: 'PROCESSED', s4: 'REOPENED' }; // s3 has no action yet

test('reminderWindow: 3-day and 1-day windows, nothing outside them', () => {
  assert.equal(reminderWindow(deadline(5), now), null);
  assert.equal(reminderWindow(deadline(3), now), 3);
  assert.equal(reminderWindow(deadline(2.5), now), 3);
  assert.equal(reminderWindow(deadline(1.01), now), 3);
  assert.equal(reminderWindow(deadline(1), now), 1);
  assert.equal(reminderWindow(deadline(0.2), now), 1);
  assert.equal(reminderWindow(deadline(-1), now), null);
});

test('one summary per advisor and coordinator covers open schedules and excludes processed schedules', async () => {
  const { overrides, calls } = makeFakes({ terms: [term(2)], students, latest });
  const result = await runDeadlineReminders({ now }, overrides);
  assert.deepEqual(calls.emits.map(e => [e.payload.reminderAudience, e.payload.advisorId, e.payload.openCount]), [
    ['advisor', 'a1', 2], ['advisor', 'a2', 1], ['coordinator', undefined, 3],
  ]);
  assert.ok(calls.emits.every((e) => e.type === 'ADVISING_DEADLINE_REMINDER'));
  assert.equal(result.openSchedules, 3);
  assert.equal(result.delivered, 4);
  assert.equal(result.window, 3);
});

test('only active Advising students that have an advisor are checked', async () => {
  const { overrides, calls } = makeFakes({ terms: [term(2)], students, latest });
  await runDeadlineReminders({ now }, overrides);
  assert.deepEqual(calls.studentFilter, { studentType: 'Advising', isActive: true, advisor: { $ne: null } });
});

test('summary keys differ per advisor and deadline window and remain stable between repeated checks', async () => {
  const a = makeFakes({ terms: [term(2)], students, latest });
  const b = makeFakes({ terms: [term(2)], students, latest });
  await runDeadlineReminders({ now }, a.overrides);
  await runDeadlineReminders({ now: new Date(now.getTime() + 60 * 60 * 1000) }, b.overrides); // an hour later
  assert.equal(a.calls.emits[0].payload.dedupeKey, b.calls.emits[0].payload.dedupeKey);
  assert.notEqual(a.calls.emits[0].payload.dedupeKey, a.calls.emits[1].payload.dedupeKey);

  const c = makeFakes({ terms: [term(0.5)], students, latest });
  await runDeadlineReminders({ now }, c.overrides); // 1-day window now
  assert.notEqual(a.calls.emits[0].payload.dedupeKey, c.calls.emits[0].payload.dedupeKey);
  assert.match(c.calls.emits[0].payload.dedupeKey, /:1d$/);
});

test('message names the deadline', async () => {
  const { overrides, calls } = makeFakes({ terms: [term(2)], students, latest });
  await runDeadlineReminders({ now }, overrides);
  assert.match(calls.emits[0].payload.details, /Advising deadline: 22 Nov 2026/);
});

test('nothing is sent when the deadline is far away, past, or there is no current term', async () => {
  for (const terms of [[term(10)], [term(-1)], []]) {
    const { overrides, calls } = makeFakes({ terms, students, latest });
    const result = await runDeadlineReminders({ now }, overrides);
    assert.ok(result.skipped);
    assert.equal(calls.emits.length, 0);
  }
});

test('dryRun lists the students and sends nothing', async () => {
  const { overrides, calls } = makeFakes({ terms: [term(2)], students, latest });
  const result = await runDeadlineReminders({ now, dryRun: true }, overrides);
  assert.equal(calls.emits.length, 0);
  assert.deepEqual(result.students, ['Open Draft', 'Not Started', 'Reopened One']);
});

test('scheduler can be switched off and stopped', () => {
  process.env.REMINDERS_ENABLED = 'false';
  assert.equal(startReminderScheduler(), null);
  delete process.env.REMINDERS_ENABLED;
  const stop = startReminderScheduler({ intervalMs: 1e9, firstRunDelayMs: 1e9 });
  assert.equal(typeof stop, 'function');
  stop();
});

test('one hundred open students with the same advisor produce one advisor summary and one coordinator summary', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ _id: `student-${i}`, advisor: 'a1', fullName: `Student ${i}` }));
  const { overrides, calls } = makeFakes({ terms: [term(2)], students: rows });
  await runDeadlineReminders({ now }, overrides);
  assert.equal(calls.emits.length, 2);
  assert.ok(calls.emits.every(call => call.payload.openCount === 100));
});

test('no reminders are created when all schedules have been processed', async () => {
  const { overrides, calls } = makeFakes({ terms: [term(2)], students, latest: Object.fromEntries(students.map(student => [student._id, 'PROCESSED'])) });
  const result = await runDeadlineReminders({ now }, overrides);
  assert.equal(result.delivered, 0);
  assert.equal(calls.emits.length, 0);
});
