const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Term = require('../models/Term');
const Room = require('../models/Room');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const {
  buildSlotOptions,
  intervalsOverlap,
  occupiedRoomCodes,
  availableRooms,
  normalizeRoomCode,
} = require('../utils/roomAvailability');
const app = require('../src/app');

// ---------- Pure rules ----------

const slot = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });
const ROOMS = [{ code: 'C7-204' }, { code: 'C7-205' }, { code: 'H1' }];

test('slot options are the distinct times in the timetable, numbered in time order', () => {
  const options = buildSlotOptions([
    slot('Sunday', '10:00', '12:00', 'A'),
    slot('Monday', '08:00', '10:00', 'B'),
    slot('Tuesday', '10:00', '12:00', 'C'),
  ]);
  assert.deepEqual(options, [
    { number: 1, label: 'Slot 1', startTime: '08:00', endTime: '10:00' },
    { number: 2, label: 'Slot 2', startTime: '10:00', endTime: '12:00' },
  ]);
});

test('intervals overlap only when startA < endB and startB < endA', () => {
  const slot1 = { startTime: '08:00', endTime: '10:00' };
  assert.equal(intervalsOverlap(slot1, { startTime: '09:00', endTime: '11:00' }), true);
  assert.equal(intervalsOverlap(slot1, { startTime: '10:00', endTime: '12:00' }), false, 'back-to-back slots do not overlap');
});

test('an occupied room is excluded, and a room with no slot anywhere is included', () => {
  const slots = [slot('Sunday', '08:00', '10:00', 'C7-205')];
  const occupied = occupiedRoomCodes(slots, { day: 'Sunday', startTime: '08:00', endTime: '10:00' });
  assert.deepEqual(availableRooms(ROOMS, occupied).map((r) => r.code), ['C7-204', 'H1']);
});

test('the same room is free on a different day and in a different slot of the same day', () => {
  const slots = [slot('Sunday', '08:00', '10:00', 'C7-205')];
  const monday = occupiedRoomCodes(slots, { day: 'Monday', startTime: '08:00', endTime: '10:00' });
  const sundayLater = occupiedRoomCodes(slots, { day: 'Sunday', startTime: '10:00', endTime: '12:00' });
  assert.equal(availableRooms(ROOMS, monday).length, 3);
  assert.equal(availableRooms(ROOMS, sundayLater).length, 3);
});

test('room codes match ignoring case and spaces', () => {
  assert.equal(normalizeRoomCode(' c7-204 '), 'C7-204');
  const occupied = occupiedRoomCodes([slot('Sunday', '08:00', '10:00', 'c7-204 ')], { day: 'Sunday', startTime: '08:00', endTime: '10:00' });
  assert.equal(availableRooms(ROOMS, occupied).some((r) => r.code === 'C7-204'), false);
});

test('when every room is occupied, nothing is available', () => {
  const slots = ROOMS.map((room) => slot('Sunday', '08:00', '10:00', room.code));
  assert.deepEqual(availableRooms(ROOMS, occupiedRoomCodes(slots, { day: 'Sunday', startTime: '08:00', endTime: '10:00' })), []);
});

// ---------- HTTP, with mocked database calls ----------

const TERM_ID = '670000000000000000000d01';
const USER_ID = '670000000000000000000d02';

const chain = (value) => ({ select: () => ({ lean: async () => value, sort: () => ({ lean: async () => value }) }) });

async function startServer(t, { offerings, slots, rooms = ROOMS.map((room) => ({ ...room, _id: room.code })) }) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'room-test-secret';
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: USER_ID, role: 'student', isActive: true }) }));
  t.mock.method(Term, 'findById', () => chain({ _id: TERM_ID, season: 'Spring', academicYear: '2025-2026' }));
  const offeringFind = t.mock.method(CourseOffering, 'find', () => chain(offerings));
  t.mock.method(Slot, 'find', () => chain(slots));
  t.mock.method(Room, 'find', () => chain(rooms));

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  t.after(() => { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; });

  return {
    base: `http://127.0.0.1:${server.address().port}/api/rooms`,
    headers: { Authorization: 'Bearer ' + jwt.sign({ id: USER_ID }, process.env.JWT_SECRET) },
    offeringFind,
  };
}

const TIMETABLE = [
  slot('Sunday', '08:00', '10:00', 'C7-205'),
  slot('Sunday', '10:00', '12:00', 'C7-204'),
  slot('Thursday', '18:00', '20:00', 'C7-204'),
];

test('availability needs a signed-in user', async (t) => {
  const { base } = await startServer(t, { offerings: [], slots: [] });
  assert.equal((await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=1`)).status, 401);
});

test('Sunday Slot 1 lists every room except the one taught then, from the term\'s published offerings only', async (t) => {
  const { base, headers, offeringFind } = await startServer(t, { offerings: [{ slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  const response = await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=1`, { headers });
  assert.equal(response.status, 200);
  const body = await response.json();

  const [filter] = offeringFind.mock.calls[0].arguments;
  assert.equal(String(filter.term), TERM_ID);
  assert.equal(filter.isPublished, true);

  assert.deepEqual(body.slot, { number: 1, label: 'Slot 1', startTime: '08:00', endTime: '10:00' });
  assert.deepEqual(body.rooms.map((r) => r.code), ['C7-204', 'H1']);
  assert.equal(body.totalRooms, 3);
  assert.equal(body.occupiedCount, 1);
});

test('changing to Slot 2 makes the room that was occupied available', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  const body = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=2`, { headers })).json();
  assert.deepEqual(body.rooms.map((r) => r.code), ['C7-205', 'H1']);
});

test('slot options come from the term\'s timetable', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  const body = await (await fetch(`${base}/slot-options?term=${TERM_ID}`, { headers })).json();
  assert.deepEqual(body.slots.map((s) => `${s.label} ${s.startTime}-${s.endTime}`), ['Slot 1 08:00-10:00', 'Slot 2 10:00-12:00', 'Slot 3 18:00-20:00']);
  assert.ok(body.days.includes('Sunday'));
});

test('invalid term, day or slot is refused with a clear message', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ slots: ['s1'] }], slots: TIMETABLE });
  assert.equal((await fetch(`${base}/availability?term=bad&day=Sunday&slot=1`, { headers })).status, 400);
  assert.equal((await fetch(`${base}/availability?term=${TERM_ID}&day=Friday&slot=1`, { headers })).status, 400);
  const badSlot = await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=9`, { headers });
  assert.equal(badSlot.status, 400);
  assert.match((await badSlot.json()).message, /from 1 to 3/);
});
