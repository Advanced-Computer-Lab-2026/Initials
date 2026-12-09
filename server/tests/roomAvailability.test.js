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

test('room codes match ignoring case and separators', () => {
  for (const code of [' c7-204 ', 'C7.204', 'C7_204', 'c7–204', 'C7 204', 'C7204']) {
    assert.equal(normalizeRoomCode(code), 'C7204');
  }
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
  const offeringFind = t.mock.method(CourseOffering, 'find', ({ term, isPublished }) => chain(offerings.filter(
    (offering) => (!offering.term || offering.term === term) &&
      (isPublished === undefined || offering.isPublished === isPublished),
  )));
  t.mock.method(Slot, 'find', ({ _id }) => chain(slots.filter((entry) => !entry._id || _id.$in.includes(entry._id))));
  t.mock.method(Slot, 'distinct', async () => [...new Set(slots.map((entry) => entry.room))]);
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
].map((entry, index) => ({ ...entry, _id: `s${index + 1}` }));

test('room inventory includes occupied rooms without running a timetable check', async (t) => {
  const { base, headers, offeringFind } = await startServer(t, { offerings: [], slots: TIMETABLE });
  assert.equal((await fetch(base)).status, 401);
  const response = await fetch(base, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).rooms.map((room) => room.code), ROOMS.map((room) => room.code));
  assert.equal(offeringFind.mock.callCount(), 0);
});

test('availability needs a signed-in user', async (t) => {
  const { base } = await startServer(t, { offerings: [], slots: [] });
  assert.equal((await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=1`)).status, 401);
});

test('only overlapping lectures, tutorials and labs on published offerings reserve rooms', async (t) => {
  const freeRoom = { _id: 'free', code: 'D4.101' };
  const { base, headers, offeringFind } = await startServer(t, {
    offerings: [
      { term: TERM_ID, isPublished: true, slots: ['lecture', 'tutorial', 'lab'] },
      { term: TERM_ID, isPublished: false, slots: ['unpublished-lab'] },
      { term: 'another-term', isPublished: true, slots: ['other-term'] },
    ],
    slots: [
      { _id: 'lecture', type: 'lecture', ...slot('Sunday', '08:00', '10:00', 'c7.205') },
      { _id: 'tutorial', type: 'tutorial', ...slot('Sunday', '08:00', '10:00', 'C7 204') },
      { _id: 'lab', type: 'lab', ...slot('Sunday', '08:30', '09:30', 'h-1') },
      { _id: 'unpublished-lab', type: 'lab', ...slot('Sunday', '08:15', '09:15', freeRoom.code) },
      { _id: 'other-term', type: 'lab', ...slot('Sunday', '08:00', '10:00', freeRoom.code) },
    ],
    rooms: [...ROOMS.map((room) => ({ ...room, _id: room.code })), freeRoom],
  });
  const response = await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=1`, { headers });
  assert.equal(response.status, 200);
  const body = await response.json();

  const [filter] = offeringFind.mock.calls[0].arguments;
  assert.deepEqual(filter, { term: TERM_ID });

  assert.deepEqual(body.slot, { number: 1, label: 'Slot 1', startTime: '08:00', endTime: '10:00' });
  assert.deepEqual(body.rooms.map((r) => r.code), [freeRoom.code]);
  assert.equal(body.totalRooms, 4);
  assert.equal(body.occupiedCount, 3);

  const custom = await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&startTime=09:00&endTime=09:30`, { headers });
  assert.equal(custom.status, 200);
  assert.deepEqual((await custom.json()).rooms.map((r) => r.code), [freeRoom.code]);

  const options = await fetch(`${base}/slot-options?term=${TERM_ID}`, { headers });
  assert.equal(options.status, 200);
  assert.deepEqual((await options.json()).slots.map((entry) => entry.startTime), ['08:00', '08:15', '08:30']);
});

test('changing to Slot 2 makes the room that was occupied available', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ isPublished: true, slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  const body = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=2`, { headers })).json();
  assert.deepEqual(body.rooms.map((r) => r.code), ['C7-205', 'H1']);
});

test('published timetable rooms are included even without an inventory record', async t => {
  const offering = { term: TERM_ID, isPublished: true, slots: ['new-lab'] };
  const { base, headers } = await startServer(t, {
    offerings: [offering],
    slots: [{ _id: 'new-lab', ...slot('Monday', '09:00', '11:00', 'x7.305') }],
  });
  const inventory = await (await fetch(`${base}?term=${TERM_ID}`, { headers })).json();
  assert.ok(inventory.rooms.some(room => room.code === 'x7.305'));
  const free = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Monday&startTime=11:00&endTime=12:00`, { headers })).json();
  assert.ok(free.rooms.some(room => room.code === 'x7.305'));
  const booked = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Monday&startTime=10:00&endTime=12:00`, { headers })).json();
  assert.equal(booked.rooms.some(room => room.code === 'x7.305'), false);
  assert.equal(booked.occupiedCount, 1);
  offering.isPublished = false;
  const reopened = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Monday&slot=1`, { headers })).json();
  assert.ok(reopened.rooms.some(room => room.code === 'x7.305'));
  offering.isPublished = true;
  const republished = await (await fetch(`${base}/availability?term=${TERM_ID}&day=Monday&slot=1`, { headers })).json();
  assert.equal(republished.rooms.some(room => room.code === 'x7.305'), false);
});

test('slot options come from the term\'s timetable', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ isPublished: true, slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  const body = await (await fetch(`${base}/slot-options?term=${TERM_ID}`, { headers })).json();
  assert.deepEqual(body.slots.map((s) => `${s.label} ${s.startTime}-${s.endTime}`), ['Slot 1 08:00-10:00', 'Slot 2 10:00-12:00', 'Slot 3 18:00-20:00']);
  assert.ok(body.days.includes('Sunday'));
});

test('invalid term, day or slot is refused with a clear message', async (t) => {
  const { base, headers } = await startServer(t, { offerings: [{ isPublished: true, slots: ['s1', 's2', 's3'] }], slots: TIMETABLE });
  assert.equal((await fetch(`${base}/availability?term=bad&day=Sunday&slot=1`, { headers })).status, 400);
  assert.equal((await fetch(`${base}/availability?term=${TERM_ID}&day=Friday&slot=1`, { headers })).status, 400);
  const badSlot = await fetch(`${base}/availability?term=${TERM_ID}&day=Sunday&slot=9`, { headers });
  assert.equal(badSlot.status, 400);
  assert.match((await badSlot.json()).message, /from 1 to 3/);
});
