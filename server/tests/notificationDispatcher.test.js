const test = require('node:test');
const assert = require('node:assert/strict');
const { emitNotification, safeEmit } = require('../services/notificationDispatcher');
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
        updateOne: async (filter, update) => {
          const key = `${filter.recipient}:${filter.dedupeKey}`;
          if (update.$setOnInsert) {
            if (sent.upserts.has(key)) return { upsertedCount: 0 };
            sent.upserts.add(key);
            (sent.contents ||= []).push({ recipient: filter.recipient, ...update.$setOnInsert });
            return { upsertedCount: 1 };
          }
          const mail = (sent.mail ||= new Map());
          const state = mail.get(key) || {};
          if (filter.$or) {
            if (state.emailSentAt || state.emailClaimedAt) return { modifiedCount: 0 };
          }
          Object.assign(state, update.$set);
          for (const field of Object.keys(update.$unset || {})) delete state[field];
          mail.set(key, state);
          return { modifiedCount: 1 };
        },
      },
      notifyMany: async (ids, content) => sent.notified.push({ ids, content }),
      sendEmail: async (mail) => sent.emails.push(mail),
    },
  };
}

const advising = { _id: 's1', fullName: 'Sara', email: 's@student.guc.edu.eg', studentType: 'Advising', isActive: true, advisor: 'a1' };
const normal = { ...advising, _id: 's2', studentType: 'Normal', advisor: null };

test('financial updates notify all active coordinators once per action, with student and record link', async () => {
  const { overrides, sent } = makeFakes({ student: advising,
    advisor: { _id: 'a1' }, coordinators: [{ _id: 'c1' }, { _id: 'c2' }] });
  overrides.User.find = filter => {
    assert.deepEqual(filter, { role: 'coordinator', isActive: true });
    return query([{ _id: 'c1' }, { _id: 'c2' }]);
  };
  const payload = { studentId: 's1', dedupeKey: 'charge:paid',
    details: 'Paid with wallet: 125.50 EGP.', link: '/extra-hours-financial-records/charge' };
  await emitNotification('FINANCIAL_RECORD_UPDATED', payload, overrides);
  await emitNotification('FINANCIAL_RECORD_UPDATED', payload, overrides);
  assert.deepEqual(sent.contents.map(row => row.recipient), ['c1', 'c2']);
  assert.ok(sent.contents.every(row => row.message.includes('Sara') && row.message.includes('125.50 EGP')));
  assert.ok(sent.contents.every(row => row.link === payload.link));
  await emitNotification('FINANCIAL_RECORD_UPDATED', { ...payload, dedupeKey: 'charge:refunded' }, overrides);
  assert.equal(sent.contents.length, 4, 'a later refund is a separate action');
});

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

test('slot-request event opens the advisor request list', async () => {
  const { overrides, sent } = makeFakes({ student: advising, advisor: { _id: 'a1' } });
  await emitNotification('SLOT_CHANGE_SUBMITTED', { studentId: 's1' }, overrides);
  assert.equal(sent.notified[0].content.link, '/advisor/slot-change-requests');
});

test('extra-hours decision opens the student request page', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  await emitNotification('EXTRA_HOURS_DECIDED', { studentId: 's1' }, overrides);
  assert.equal(sent.notified[0].content.link, '/student/extra-hours');
});

test('payload.link overrides the event link only when it stays inside the app', async () => {
  const run = async (link) => {
    const { overrides, sent } = makeFakes({ student: advising });
    await emitNotification('EXTRA_HOURS_DECIDED', { studentId: 's1', link }, overrides);
    return sent.notified[0].content.link;
  };
  assert.equal(await run('/students/123'), '/students/123');
  assert.equal(await run('https://evil.example'), '/student/extra-hours');
  assert.equal(await run('//evil.example'), '/student/extra-hours');
});

test('failed warning emails are retried without duplicating the in-app warning', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  const payload = { studentId: 's1', dedupeKey: 'second-completed-term' };
  overrides.sendEmail = async () => { throw new Error('SMTP unavailable'); };
  await emitNotification('PROBATION_WARNING', payload, overrides);
  overrides.sendEmail = async mail => sent.emails.push(mail);
  await emitNotification('PROBATION_WARNING', payload, overrides);
  await emitNotification('PROBATION_WARNING', payload, overrides);
  assert.equal(sent.upserts.size, 1);
  assert.equal(sent.emails.length, 1);
});

test('deadline reminders link each role to a page they can access', async () => {
  const { overrides, sent } = makeFakes({ student: advising,
    advisor: { _id: 'a1', role: 'ta' }, coordinators: [{ _id: 'c1', role: 'coordinator' }] });
  await emitNotification('ADVISING_DEADLINE_REMINDER', { studentId: 's1', dedupeKey: 'deadline' }, overrides);
  assert.deepEqual(sent.contents.map(row => row.link), ['/advisor/students', '/students']);
});

test('simultaneous warning checks create one alert and send one email', async () => {
  const { overrides, sent } = makeFakes({ student: advising });
  const payload = { studentId: 's1', dedupeKey: 'same-semester' };
  const results = await Promise.all([
    emitNotification('PROBATION_WARNING', payload, overrides),
    emitNotification('PROBATION_WARNING', payload, overrides),
  ]);
  assert.equal(results.reduce((total, row) => total + row.delivered, 0), 1);
  assert.equal(sent.emails.length, 1);
});

test('notification storage failure is contained by safeEmit', async () => {
  const { overrides } = makeFakes({ student: advising });
  overrides.Notification.updateOne = async () => { throw new Error('notification storage unavailable'); };
  const result = await safeEmit('PROBATION_WARNING', { studentId: 's1', dedupeKey: 'semester' }, overrides);
  assert.equal(result.delivered, 0);
  assert.equal(result.skipped, 'error');
});

test('combined reminders notify only the specified advisor or coordinators, once per recipient', async () => {
  const { overrides, sent } = makeFakes({
    advisor: { _id: 'a1', role: 'ta', email: 'advisor@guc.edu.eg' },
    coordinators: [{ _id: 'c1', role: 'coordinator', email: 'c1@guc.edu.eg' }, { _id: 'c2', role: 'coordinator', email: 'c2@guc.edu.eg' }],
  });
  overrides.Student.findById = () => { throw new Error('A summary must not load an individual student'); };
  const advisorPayload = { reminderAudience: 'advisor', advisorId: 'a1', openCount: 12, dedupeKey: 'advisor:deadline:3d' };
  await emitNotification('ADVISING_DEADLINE_REMINDER', advisorPayload, overrides);
  await emitNotification('ADVISING_DEADLINE_REMINDER', advisorPayload, overrides);
  assert.equal(sent.contents.length, 1);
  assert.equal(sent.contents[0].recipient, 'a1');
  assert.match(sent.contents[0].message, /12 advising schedules remain open/);
  assert.equal(sent.emails.length, 1);
  await emitNotification('ADVISING_DEADLINE_REMINDER', { reminderAudience: 'coordinator', openCount: 20, dedupeKey: 'coordinator:deadline:3d' }, overrides);
  assert.deepEqual(sent.contents.map(row => row.recipient), ['a1', 'c1', 'c2']);
  assert.ok(sent.contents.slice(1).every(row => row.link === '/students' && row.message.includes('20 advising schedules')));
  assert.equal(sent.emails.length, 3);
});
