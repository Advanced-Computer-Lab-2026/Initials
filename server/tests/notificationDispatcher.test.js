const test = require('node:test');
const assert = require('node:assert/strict');
const { emitNotification } = require('../services/notificationDispatcher');
const { EVENTS } = require('../utils/notificationEvents');

// Chainable stand-in for a Mongoose query: .select(...).lean() resolves to `value`.
const query = (value) => ({ select: () => ({ lean: async () => value }), lean: async () => value });

function makeFakes({ student, advisor, coordinators = [] }) {
  const sent = { notified: [], emails: [], upserts: new Set() };
  return {
    sent,
    overrides: {
      Student: { findById: () => query(student) },
      User: {
        findOne: (filter) => {
          sent.advisorFilter = filter;
          return query(advisor || null);
        },
        find: () => query(coordinators),
      },
      Notification: {
        updateOne: async (filter) => {
          const key = `${filter.recipient}:${filter.dedupeKey}`;
          if (sent.upserts.has(key)) return { upsertedCount: 0 };
          sent.upserts.add(key);
          return { upsertedCount: 1 };
        },
      },
      notifyMany: async (ids, content) => sent.notified.push({ ids, content }),
      sendEmail: async (mail) => sent.emails.push(mail),
    },
  };
}

const advising = { _id: 's1', fullName: 'Sara', email: 's@student.guc.edu.eg', studentType: 'Advising', isActive: true, advisor: 'a1' };
const normal = { ...advising, _id: 's2', studentType: 'Normal', advisor: null };

test('student event reaches an Advising student', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  const result = await emitNotification('SLOT_CHANGE_DECIDED', { studentId: 's1' }, overrides);
  assert.equal(result.delivered, 1);
  assert.deepEqual(sent.notified[0].ids, ['s1']);
});

test('Req. 117: event for the other student type is skipped', async () => {
  const { overrides, sent } = makeFakes({ student: normal });
  const result = await emitNotification('SLOT_CHANGE_DECIDED', { studentId: 's2' }, overrides);
  assert.equal(result.delivered, 0);
  assert.equal(sent.notified.length, 0);
});

test('swap events only reach Normal students', async () => {
  const { overrides } = makeFakes({ student: advising });
  const result = await emitNotification('SWAP_COMPLETED', { studentId: 's1' }, overrides);
  assert.equal(result.delivered, 0);
});

test('inactive student gets nothing', async () => {
  const { overrides } = makeFakes({ student: { ...advising, isActive: false } });
  const result = await emitNotification('SCHEDULE_PROCESSED', { studentId: 's1' }, overrides);
  assert.equal(result.delivered, 0);
});

test('Req. 119: advisor defaults to the student\'s assigned advisor and message names the student', async () => {
  const { overrides, sent } = makeFakes({ student: advising, advisor: { _id: 'a1', email: 'a@guc.edu.eg' } });
  await emitNotification('SLOT_CHANGE_SUBMITTED', { studentId: 's1' }, overrides);
  assert.deepEqual(sent.notified[0].ids, ['a1']);
  assert.match(sent.notified[0].content.message, /Sara/);
});

test('Req. 120: every active coordinator is notified', async () => {
  const { overrides, sent } = makeFakes({ student: advising, coordinators: [{ _id: 'c1' }, { _id: 'c2' }] });
  const result = await emitNotification('EXIT_EXAM_REQUESTED', { studentId: 's1' }, overrides);
  assert.equal(result.delivered, 2);
  assert.deepEqual(sent.notified[0].ids, ['c1', 'c2']);
});

test('Req. 118: probation warning is emailed to the student', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  await emitNotification('PROBATION_WARNING', { studentId: 's1', dedupeKey: 'sem-2026-winter' }, overrides);
  assert.equal(sent.emails.length, 1);
  assert.equal(sent.emails[0].to, 's@student.guc.edu.eg');
  assert.match(sent.emails[0].text, /termination/);
});

test('dedupeKey: second identical emit delivers and emails nothing', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  const payload = { studentId: 's1', dedupeKey: 'sem-2026-winter' };
  const first = await emitNotification('PROBATION_WARNING', payload, overrides);
  const second = await emitNotification('PROBATION_WARNING', payload, overrides);
  assert.equal(first.delivered, 1);
  assert.equal(second.delivered, 0);
  assert.equal(sent.emails.length, 1);
});

test('Req. 121: reminder reaches the advisor and the coordinators once each', async () => {
  const { overrides, sent } = makeFakes({
    student: advising,
    advisor: { _id: 'a1', email: 'a@guc.edu.eg' },
    coordinators: [{ _id: 'c1', email: 'c@guc.edu.eg' }],
  });
  const result = await emitNotification('ADVISING_DEADLINE_REMINDER', { studentId: 's1', dedupeKey: 'x' }, overrides);
  assert.equal(result.delivered, 2);
  assert.equal(sent.emails.length, 2);
});

test('an email failure does not stop the in-app notification', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  overrides.sendEmail = async () => {
    throw new Error('smtp down');
  };
  const result = await emitNotification('PROBATION_WARNING', { studentId: 's1' }, overrides);
  assert.equal(result.delivered, 1);
  assert.equal(sent.notified.length, 1);
});

test('unknown event name throws', async () => {
  await assert.rejects(() => emitNotification('NOT_REAL', {}, makeFakes({}).overrides), /Unknown notification event/);
});

test('every event has a valid audience, title, message and link', () => {
  for (const [name, e] of Object.entries(EVENTS)) {
    assert.ok(['student', 'advisor', 'coordinator'].includes(e.audience), `${name} audience`);
    assert.ok(e.title, `${name} title`);
    // A link is optional, but when present it must stay inside the app.
    if (e.link) assert.ok(e.link.startsWith('/') && !e.link.startsWith('//'), `${name} link`);
    assert.equal(typeof e.message({}), 'string', `${name} message`);
  }
});

test('advisor lookup uses a TA who is in the advising system (there is no advisor role)', async () => {
  const { overrides, sent } = makeFakes({ student: advising, advisor: { _id: 'a1', email: 'a@guc.edu.eg' } });
  await emitNotification('SLOT_CHANGE_SUBMITTED', { studentId: 's1' }, overrides);
  assert.equal(sent.advisorFilter.role, 'ta');
  assert.equal(sent.advisorFilter.inAdvisingSystem, true);
  assert.equal(sent.advisorFilter.isActive, true);
});

test('advisor event opens the advisor student list', async () => {
  const { overrides, sent } = makeFakes({ student: advising, advisor: { _id: 'a1' } });
  await emitNotification('SLOT_CHANGE_SUBMITTED', { studentId: 's1' }, overrides);
  assert.equal(sent.notified[0].content.link, '/advisor/students');
});

test('event without a page yet has no link, so a click only marks it read', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  await emitNotification('EXTRA_HOURS_DECIDED', { studentId: 's1' }, overrides);
  assert.equal(sent.notified[0].content.link, undefined);
});

test('payload.link overrides the event link only when it stays inside the app', async () => {
  const run = async (link) => {
    const { overrides, sent } = makeFakes({ student: advising });
    await emitNotification('EXTRA_HOURS_DECIDED', { studentId: 's1', link }, overrides);
    return sent.notified[0].content.link;
  };
  assert.equal(await run('/students/123'), '/students/123');
  assert.equal(await run('https://evil.example'), undefined);
  assert.equal(await run('//evil.example'), undefined);
});