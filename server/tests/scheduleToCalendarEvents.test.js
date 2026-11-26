process.env.JWT_SECRET ||= 'test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const { firstOccurrence, buildEvents, loadSyncableSchedule } = require('../services/scheduleToCalendarEvents');
const { getWorkflowState } = require('../services/workflowStatus');
const { isAccessRevoked, httpStatus } = require('../services/googleCalendarService');

// 20 Sep 2026 is a Sunday; teaching runs until 18 Dec 2026.
const term = {
  _id: 't1',
  season: 'Winter',
  academicYear: '2026-2027',
  isCurrent: true,
  teachingStart: new Date('2026-09-20T00:00:00Z'),
  teachingEnd: new Date('2026-12-18T00:00:00Z'),
};
const lecture = {
  courseCode: 'CSEN 501',
  courseName: 'Data Base I',
  type: 'lecture',
  groupNumber: 2,
  day: 'Saturday',
  startTime: '08:15',
  endTime: '09:45',
  room: 'H14',
  instructor: 'Dr. Salma',
};

test('firstOccurrence: next matching weekday on or after the teaching start', () => {
  assert.equal(firstOccurrence(term.teachingStart, 'Sunday'), '2026-09-20'); // same day
  assert.equal(firstOccurrence(term.teachingStart, 'Monday'), '2026-09-21');
  assert.equal(firstOccurrence(term.teachingStart, 'Saturday'), '2026-09-26');
  assert.equal(firstOccurrence(term.teachingStart, 'Thursday'), '2026-09-24');
});

test('firstOccurrence uses the Cairo calendar day, not the UTC one', () => {
  // 22:30 UTC on 19 Sep is already 20 Sep in Cairo (UTC+3 in September).
  assert.equal(firstOccurrence(new Date('2026-09-19T22:30:00Z'), 'Sunday'), '2026-09-20');
});

test('buildEvents: one weekly event per session with code, name, type, time, room, instructor', () => {
  const [event] = buildEvents([lecture], term);
  assert.equal(event.summary, 'CSEN 501 Data Base I (Lecture) — Dr. Salma');
  assert.equal(event.location, 'H14');
  assert.match(event.description, /Group 2/);
  assert.match(event.description, /Slot type: Lecture/);
  assert.match(event.description, /Instructor: Dr\. Salma/);
  assert.deepEqual(event.start, { dateTime: '2026-09-26T08:15:00', timeZone: 'Africa/Cairo' });
  assert.deepEqual(event.end, { dateTime: '2026-09-26T09:45:00', timeZone: 'Africa/Cairo' });
  assert.deepEqual(event.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20261218T235959Z']);
});

test('buildEvents: an unassigned instructor is identified without inventing a name', () => {
  const [event] = buildEvents([{ ...lecture, instructor: '' }], term);
  assert.equal(event.summary, 'CSEN 501 Data Base I (Lecture)');
  assert.equal(event.description, 'Slot type: Lecture\nGroup 2\nInstructor: Not assigned');
});

test('buildEvents: tutorial and lab sessions are labelled and kept separate', () => {
  const events = buildEvents([lecture, { ...lecture, type: 'tutorial', day: 'Monday' }, { ...lecture, type: 'lab', day: 'Thursday' }], term);
  assert.deepEqual(events.map((e) => e.summary.match(/\((.*)\)/)[1]), ['Lecture', 'Tutorial', 'Lab']);
  assert.match(events[1].description, /Slot type: Tutorial\nTutorial 2/);
  assert.match(events[2].description, /Slot type: Lab\nTutorial 2/);
});

test('each exported session uses the instructor assigned to that specific slot', async () => {
  const found = { status: 'Processed', courses: [{
    courseOffering: { course: { courseCode: 'CSEN 501', name: 'Data Base I' } },
    lectureSlots: [slot({ instructor: { fullName: 'Dr. Salma' } })],
    tutorialSlots: [slot({ type: 'tutorial', instructor: { fullName: 'Ahmed Hassan' } })],
    labSlots: [slot({ type: 'lab', instructor: { fullName: 'Mona Ali' } })],
  }] };
  for (const studentType of ['Normal', 'Advising']) {
    const { overrides } = fakes({ student: { _id: 's1', studentType }, found });
    const loaded = await loadSyncableSchedule('s1', { overrides });
    const events = buildEvents(loaded.sessions, loaded.term);
    assert.deepEqual(events.map(event => event.summary), [
      'CSEN 501 Data Base I (Lecture) — Dr. Salma',
      'CSEN 501 Data Base I (Tutorial) — Ahmed Hassan',
      'CSEN 501 Data Base I (Lab) — Mona Ali',
    ]);
    assert.match(events[2].description, /Instructor: Mona Ali/);
  }
});

test('buildEvents: a weekday that never occurs while teaching runs is skipped', () => {
  const shortTerm = { ...term, teachingEnd: new Date('2026-09-22T00:00:00Z') }; // Sun-Tue only
  const events = buildEvents([lecture, { ...lecture, day: 'Monday' }], shortTerm);
  assert.equal(events.length, 1);
  assert.equal(events[0].start.dateTime, '2026-09-21T08:15:00');
});

// ---- loadSyncableSchedule, with fake models ----

const slot = (overrides) => ({ type: 'lecture', groupNumber: 2, day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'H14', instructor: { fullName: 'Dr. Salma' }, ...overrides });
const schedule = {
  courses: [
    {
      courseOffering: { course: { courseCode: 'CSEN 501', name: 'Data Base I' } },
      lectureSlots: [slot()],
      tutorialSlots: [slot({ type: 'tutorial', day: 'Monday', instructor: null })],
      labSlots: [],
    },
    { courseOffering: { course: null }, lectureSlots: [slot()], tutorialSlots: [], labSlots: [] }, // broken reference
  ],
};

function fakes({ terms = [term], student = { _id: 's1', studentType: 'Normal' }, found = schedule, action } = {}) {
  const calls = {};
  const query = (value) => {
    const chain = { populate: () => chain, lean: async () => value };
    return chain;
  };
  return {
    calls,
    overrides: {
      Term: { find: () => ({ lean: async () => terms }) },
      Student: { findById: () => ({ select: () => ({ lean: async () => student }) }) },
      StudentSchedule: { findOne: (filter) => ((calls.filter = filter), query(found)) },
      getLatestActions: async () => new Map(action ? [['s1', { action }]] : []),
      getWorkflowState,
    },
  };
}

test('loads sessions for a Normal student, skipping a course that no longer exists', async () => {
  const { overrides, calls } = fakes();
  const result = await loadSyncableSchedule('s1', { overrides });
  assert.equal(result.sessions.length, 2);
  assert.deepEqual(result.sessions.map((s) => [s.type, s.instructor]), [['lecture', 'Dr. Salma'], ['tutorial', '']]);
  assert.equal(calls.filter.status, 'Processed');
  assert.equal(calls.filter.term, 't1');
});

test('an Advising student can sync only once the workflow status is Processed', async () => {
  const advising = { _id: 's1', studentType: 'Advising' };
  for (const action of [undefined, 'DRAFT_SAVED', 'APPROVED', 'REOPENED']) {
    const { overrides } = fakes({ student: advising, action });
    assert.deepEqual(await loadSyncableSchedule('s1', { overrides }), { error: 'not-processed' });
  }
  const { overrides } = fakes({ student: advising, action: 'PROCESSED' });
  assert.equal((await loadSyncableSchedule('s1', { overrides })).sessions.length, 2);
});

test('calendar sync follows the saved status of this term when other workflow actions exist', async () => {
  const student = { _id: 's1', studentType: 'Advising' };
  const draft = fakes({ student, found: { ...schedule, status: 'Draft' }, action: 'PROCESSED' });
  assert.deepEqual(await loadSyncableSchedule('s1', { overrides: draft.overrides }), { error: 'not-processed' });
  const processed = fakes({ student, found: { ...schedule, status: 'Processed' }, action: 'DRAFT_SAVED' });
  assert.equal((await loadSyncableSchedule('s1', { overrides: processed.overrides })).sessions.length, 2);
});

test('says why nothing can be synced', async () => {
  assert.deepEqual(await loadSyncableSchedule('s1', { overrides: fakes({ terms: [] }).overrides }), { error: 'no-term' });
  assert.deepEqual(await loadSyncableSchedule('s1', { overrides: fakes({ student: null }).overrides }), { error: 'no-student' });
  assert.deepEqual(await loadSyncableSchedule('s1', { overrides: fakes({ found: null }).overrides }), { error: 'no-schedule' });
});

// ---- Google error helpers ----

test('isAccessRevoked recognises a revoked token however the error is shaped', () => {
  assert.equal(isAccessRevoked(new Error('invalid_grant')), true);
  assert.equal(isAccessRevoked({ response: { data: { error: 'invalid_grant' } } }), true);
  assert.equal(isAccessRevoked({ code: '401' }), true);
  assert.equal(isAccessRevoked({ code: 401 }), true);
  assert.equal(isAccessRevoked(new Error('socket hang up')), false);
  assert.equal(isAccessRevoked({ code: 500 }), false);
});

test('httpStatus reads numeric and string codes', () => {
  assert.equal(httpStatus({ code: '404' }), 404);
  assert.equal(httpStatus({ status: 410 }), 410);
  assert.equal(httpStatus({}), 0);
});
