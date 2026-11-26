process.env.JWT_SECRET ||= 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const { syncStudentCalendar, SyncError } = require('../services/calendarSync');

const term = {
  _id: 't1',
  season: 'Winter',
  academicYear: '2026-2027',
  teachingStart: new Date('2026-09-20T00:00:00Z'),
  teachingEnd: new Date('2026-12-18T00:00:00Z'),
};
const sessions = [
  { courseCode: 'CSEN 501', courseName: 'Data Base I', type: 'lecture', groupNumber: 2, day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'H14', instructor: 'Dr. Salma' },
  { courseCode: 'CSEN 502', courseName: 'Theory', type: 'tutorial', groupNumber: 2, day: 'Monday', startTime: '10:00', endTime: '11:30', room: 'H14', instructor: '' },
];
const now = new Date('2026-11-09T10:00:00Z');

function fakes({ connection = { _id: 'c1', refreshToken: 'enc', eventIds: ['old1', 'old2'] }, loaded = { term, sessions }, google = {} } = {}) {
  const calls = { created: [], deleted: [], updated: null, removedConnection: false, order: [] };
  return {
    calls,
    overrides: {
      CalendarConnection: {
        findOne: () => ({ select: async () => connection }),
        updateOne: async (filter, update) => {
          calls.updated = { filter, update };
        },
        deleteOne: async () => {
          calls.removedConnection = true;
        },
      },
      loadSchedule: async () => loaded,
      google: {
        decryptToken: (value) => `plain-${value}`,
        isAccessRevoked: (error) => error.message === 'invalid_grant',
        createEvents: async (token, events) => {
          calls.order.push('create');
          calls.created.push({ token, events });
          return events.map((_, i) => `new${i + 1}`);
        },
        deleteEvents: async (token, ids) => {
          calls.order.push('delete');
          calls.deleted.push({ token, ids });
        },
        deleteTaggedEvents: async (token, keep) => {
          calls.order.push('deleteTagged');
          calls.tagged = { token, keep };
        },
        ...google,
      },
    },
  };
}

test('creates one event per session, then removes the previous sync, and remembers the new ids', async () => {
  const { overrides, calls } = fakes();
  const result = await syncStudentCalendar('u1', { now, overrides });
  assert.equal(result.created, 2);
  assert.equal(result.term, 'Winter 2026-2027');
  assert.equal(calls.created[0].token, 'plain-enc');
  assert.equal(calls.created[0].events.length, 2);
  assert.match(calls.created[0].events[0].summary, /\(Lecture\) — Dr\. Salma/);
  assert.match(calls.created[0].events[0].description, /Slot type: Lecture/);
  assert.match(calls.created[0].events[0].description, /Instructor: Dr\. Salma/);
  assert.match(calls.created[0].events[1].description, /Slot type: Tutorial/);
  assert.deepEqual(calls.deleted[0].ids, ['old1', 'old2']);
  assert.deepEqual(calls.order, ['create', 'delete', 'deleteTagged']); // never delete before the new ones exist
  assert.deepEqual(calls.updated.update.eventIds, ['new1', 'new2']);
  assert.equal(calls.updated.update.lastSyncedAt, now);
});

test('no connected calendar: asks the student to connect first', async () => {
  const { overrides } = fakes({ connection: null });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e instanceof SyncError && e.status === 404 && /Connect/.test(e.message));
});

test('a schedule that is not processed is refused with a clear message', async () => {
  const { overrides, calls } = fakes({ loaded: { error: 'not-processed' } });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e.status === 409 && /not processed/.test(e.message));
  assert.equal(calls.created.length, 0);
});

test('missing term, student or schedule give their own messages', async () => {
  for (const [error, status] of [['no-term', 409], ['no-student', 404], ['no-schedule', 404]]) {
    const { overrides } = fakes({ loaded: { error } });
    await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e.status === status);
  }
});

test('a term without teaching dates cannot be synced', async () => {
  const { overrides } = fakes({ loaded: { term: { ...term, teachingEnd: null }, sessions } });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e.status === 409 && /teaching dates/.test(e.message));
});

test('a schedule with no sessions is refused', async () => {
  const { overrides } = fakes({ loaded: { term, sessions: [] } });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e.status === 409 && /no sessions/.test(e.message));
});

test('revoked access removes the connection and asks the student to reconnect', async () => {
  const { overrides, calls } = fakes({
    google: {
      createEvents: async () => {
        throw new Error('invalid_grant');
      },
    },
  });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), (e) => e.status === 409 && /connect again/.test(e.message));
  assert.equal(calls.removedConnection, true);
  assert.equal(calls.deleted.length, 0); // the old events stay untouched
});

test('another Google failure is passed on and leaves the previous sync in place', async () => {
  const { overrides, calls } = fakes({
    google: {
      createEvents: async () => {
        throw new Error('quota exceeded');
      },
    },
  });
  await assert.rejects(() => syncStudentCalendar('u1', { now, overrides }), /quota exceeded/);
  assert.equal(calls.deleted.length, 0);
  assert.equal(calls.updated, null);
});

test('events whose ids were lost are still removed, and the new ones are kept', async () => {
  const { overrides, calls } = fakes({ connection: { _id: 'c1', refreshToken: 'enc', eventIds: [] } });
  await syncStudentCalendar('u1', { now, overrides });
  assert.deepEqual(calls.tagged, { token: 'plain-enc', keep: ['new1', 'new2'] });
});
