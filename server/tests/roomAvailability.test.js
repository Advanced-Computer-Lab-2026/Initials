const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { updateSlot } = require('../controllers/offeringController');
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

const chain = value => {
  const query = {
    select: () => query, sort: () => query, session: () => query, populate: () => query,
    lean: async () => value, then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return query;
};

async function startServer(t, { offerings, slots, rooms = ROOMS.map((room) => ({ ...room, _id: room.code })) }) {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'room-test-secret';
  t.mock.method(User, 'findById', () => ({ select: async () => ({ _id: USER_ID, role: 'student', isActive: true }) }));
  t.mock.method(Term, 'findById', () => chain({ _id: TERM_ID, season: 'Spring', academicYear: '2025-2026' }));
  t.mock.method(Term, 'find', ({ termStart, termEnd }) => {
    const match = new Date('2026-12-01') < termStart.$lt && new Date('2026-12-31') >= termEnd.$gte;
    return chain(match ? [{ _id: TERM_ID, season: 'Winter', academicYear: '2026-2027',
      termStart: new Date('2026-12-01'), teachingStart: new Date('2026-12-01'), teachingEnd: new Date('2026-12-29') }] : []);
  });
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

test('date-based finder resolves the term and filters registered rooms for the whole range', async (t) => {
  const rooms = [
    { _id: 'a', code: 'C1-1', building: 'C1', roomType: 'Lab', capacity: 30 },
    { _id: 'b', code: 'C1-2', building: 'C1', roomType: 'Lab', capacity: 30 },
    { _id: 'c', code: 'C1-3', building: 'C1', roomType: 'Classroom', capacity: 40 },
    { _id: 'd', code: 'C1-4', building: 'C1', roomType: 'Lab', capacity: 10 },
  ];
  const { base, headers } = await startServer(t, {
    rooms,
    offerings: [{ term: TERM_ID, isPublished: true, slots: ['morning', 'later'] }],
    slots: [
      { _id: 'morning', ...slot('Sunday', '08:00', '09:30', 'Y1-1') },
      { _id: 'later', ...slot('Sunday', '10:00', '11:30', 'C1-1') },
    ],
  });
  const request = path => fetch(base + path, { headers });
  const options = await (await request('/slot-options?date=2026-12-06')).json();
  assert.equal(options.term.id, TERM_ID);
  assert.equal(options.day, 'Sunday');
  assert.deepEqual(options.roomTypes, ['Classroom', 'Lab']);
  assert.deepEqual(options.capacities, [10, 30, 40]);
  assert.deepEqual(options.afterHours, { label: 'After teaching hours', startTime: '11:30', endTime: '24:00' });
  const criteria = 'date=2026-12-06&building=C1&roomType=Lab&minCapacity=20';
  const multi = await request('/availability?' + criteria + '&startSlot=1&slotCount=2');
  assert.equal(multi.status, 200);
  const result = await multi.json();
  assert.deepEqual(result.rooms.map(room => room.code), ['C1-2']);
  assert.deepEqual([result.period.startTime, result.period.endTime], ['08:00', '11:30']);
  const custom = await (await request('/availability?' + criteria + '&startTime=09:45&endTime=10:15')).json();
  assert.deepEqual(custom.rooms.map(room => room.code), ['C1-2']);
  const afterHours = await (await request('/availability?' + criteria + '&mode=afterHours')).json();
  assert.deepEqual(afterHours.rooms.map(room => room.code), ['C1-1', 'C1-2']);
  assert.equal((await request('/slot-options?date=2027-01-01')).status, 404);
  assert.equal((await request('/slot-options?date=2026-02-30')).status, 400);
  assert.equal((await request('/availability?' + criteria.replace('minCapacity=20', 'minCapacity=x') + '&startSlot=1')).status, 400);
});
test('semester search excludes any assigned overlap and offers day-specific after-hours times', async (t) => {
  const rooms = [
    { _id: 'one', code: 'C3-201', building: 'C3', roomType: 'Classroom', capacity: 45 },
    { _id: 'two', code: 'C3-202', building: 'C3', roomType: 'Classroom', capacity: 45 },
  ];
  const { base, headers } = await startServer(t, {
    rooms,
    offerings: [{ term: TERM_ID, isPublished: true, slots: ['first', 'thursday'] },
      { term: TERM_ID, isPublished: false, slots: ['second'] }],
    slots: [
      { _id: 'first', ...slot('Sunday', '08:00', '09:30', 'C3-201') },
      { _id: 'second', ...slot('Sunday', '10:00', '11:30', 'C3-202') },
      { _id: 'thursday', ...slot('Thursday', '16:00', '18:00', 'C3-201') },
    ],
  });
  const options = await (await fetch(base + '/slot-options?term=' + TERM_ID, { headers })).json();
  assert.equal(options.hasSchedule, true);
  assert.ok(options.days.includes('Sunday'));
  assert.equal(options.afterHoursByDay.Sunday.startTime, '11:30');
  assert.equal(options.afterHoursByDay.Thursday.startTime, '18:00');
  const url = base + '/availability?term=' + TERM_ID + '&day=Sunday';
  const single = await (await fetch(url + '&mode=slots&startSlot=1', { headers })).json();
  assert.deepEqual(single.rooms.map(room => room.code), ['C3-202']);
  const consecutive = await (await fetch(url + '&mode=slots&startSlot=1&slotCount=2', { headers })).json();
  assert.deepEqual(consecutive.rooms, []);
  const custom = await (await fetch(url + '&mode=custom&startTime=09:45&endTime=10:15', { headers })).json();
  assert.deepEqual(custom.rooms.map(room => room.code), ['C3-201']);
  const after = await (await fetch(url + '&mode=afterHours', { headers })).json();
  assert.equal(after.period.startTime, '11:30');
  assert.equal(after.rooms.length, 2);
});

test('semester without room assignments exposes an empty timetable and refuses availability results', async (t) => {
  const { base, headers } = await startServer(t, {
    offerings: [{ isPublished: true, slots: ['placeholder'] }],
    slots: [{ _id: 'placeholder', ...slot('Sunday', '08:00', '10:00', 'CSEN202-1-lab') }],
  });
  const metadata = await (await fetch(base + '/slot-options?term=' + TERM_ID, { headers })).json();
  assert.equal(metadata.hasSchedule, false);
  const response = await fetch(base + '/availability?term=' + TERM_ID + '&day=Sunday&mode=custom&startTime=08:00&endTime=11:00', { headers });
  assert.equal(response.status, 409);
  assert.match((await response.json()).message, /No room assignments/);
});
test('physical room identity, category filters and unresolved overlaps stay consistent', async (t) => {
  const rooms = [
    { _id: 'one', code: 'C3-201', building: 'C3', roomType: 'Classroom', capacity: 45 },
    { _id: 'two', code: 'C7-203', building: 'C7', roomType: 'Tutorial Room', capacity: 40 },
    { _id: 'three', code: 'D4.101', building: 'D4', roomType: 'Lab', capacity: 30 },
    { _id: 'four', code: 'A1-101', building: 'A1', roomType: 'Lecture hall', capacity: 150 },
    { _id: 'five', code: 'B2-203', building: 'B2', roomType: 'Tutorial Room', capacity: 20 },
  ];
  const assigned = { _id: 'tutorial', roomId: 'one', ...slot('Sunday', '08:00', '10:00', 'outdated cached label') };
  const unresolved = { _id: 'unresolved', ...slot('Sunday', '12:00', '14:00', 'CSEN1001-1-lab') };
  const { base, headers } = await startServer(t, {
    rooms, offerings: [{ term: TERM_ID, slots: ['tutorial', 'unresolved'] }], slots: [assigned, unresolved],
  });
  const search = (interval, filters = '') => fetch(base + '/availability?term=' + TERM_ID
    + '&day=Sunday&mode=custom&' + interval + filters, { headers });
  const morning = 'startTime=08:00&endTime=10:00';
  const filters = '&building=C&roomType=Tutorial%20Room&minCapacity=40';
  const first = await (await search(morning, filters)).json();
  assert.deepEqual(first.rooms.map(room => room.code), ['C7-203']);
  assert.equal(first.rooms[0].building, 'C');
  assert.equal(first.rooms[0].roomType, 'Tutorial Room');
  assert.equal((await (await search(morning, filters.replace('40', '50'))).json()).rooms.length, 0);
  for (const [building, code] of [['A', 'A1-101'], ['B', 'B2-203'], ['D', 'D4.101']]) {
    assert.deepEqual((await (await search(morning, '&building=' + building)).json()).rooms.map(room => room.code), [code]);
  }
  assigned.roomId = 'two';
  const moved = await (await search(morning, filters)).json();
  assert.deepEqual(moved.rooms.map(room => room.code), ['C3-201']);
  for (const interval of ['startTime=12:00&endTime=14:00', 'startTime=11:30&endTime=12:15']) {
    const response = await search(interval, filters);
    assert.equal(response.status, 409);
    assert.match((await response.json()).message, /unresolved room/);
  }
});

test('physical allocator requires compatible type, adequate capacity and a free time', () => {
  const { availableRoomFor, indexRooms, roomAssignmentProblem } = require('../services/physicalRooms');
  const rooms = [
    { _id: '1', code: 'C3-201', roomType: 'Classroom', capacity: 45 },
    { _id: '2', code: 'H1', roomType: 'Lecture hall', capacity: 200 },
    { _id: '3', code: 'D4.101', roomType: 'Lab', capacity: 30 },
  ];
  const inventory = indexRooms(rooms);
  const candidate = { ...slot('Monday', '09:00', '10:00', ''), type: 'lecture', capacity: 40 };
  assert.equal(availableRoomFor(candidate, inventory, []).code, 'H1');
  assert.equal(availableRoomFor(candidate, inventory, [slot('Monday', '08:00', '09:30', 'H1')]), undefined);
  assert.equal(availableRoomFor(candidate, inventory, [slot('Monday', '08:00', '09:00', 'H1')]).code, 'H1');
  assert.match(roomAssignmentProblem(candidate, rooms[0]), /Lecture Hall/);
  assert.equal(availableRoomFor({ ...candidate, type: 'lab' }, inventory, []), undefined);
});
test('Course Offerings room edit immediately changes the availability results', async (t) => {
  const offeringId = '670000000000000000000101';
  const slotId = '670000000000000000000102';
  const otherSlotId = '670000000000000000000103';
  const rooms = [
    { _id: 'old', code: 'C3-201', building: 'C3', roomType: 'Classroom', capacity: 45 },
    { _id: 'next', code: 'C7-203', building: 'C7', roomType: 'Tutorial Room', capacity: 40 },
    { _id: 'conflict', code: 'C7-204', building: 'C7', roomType: 'Tutorial Room', capacity: 40 },
    { _id: 'small', code: 'C7-205', building: 'C7', roomType: 'Tutorial Room', capacity: 10 },
    { _id: 'lab', code: 'D4.101', building: 'D4', roomType: 'Lab', capacity: 30 },
  ];
  const offering = { _id: offeringId, term: TERM_ID, slots: [slotId, otherSlotId], instructors: [], isPublished: true };
  const record = {
    _id: slotId, ...slot('Sunday', '08:00', '10:00', 'C3-201'), roomId: 'old',
    type: 'tutorial', groupNumber: 1, capacity: 30, assignedCount: 0,
    toObject() { return { ...this }; }, async save() {},
  };
  const other = { _id: otherSlotId, ...slot('Sunday', '09:30', '11:00', 'C7-204'), roomId: 'conflict' };
  const { base, headers } = await startServer(t, { offerings: [offering], slots: [record, other], rooms });
  t.mock.method(CourseOffering, 'findById', () => chain(offering));
  t.mock.method(Slot, 'findById', () => chain(record));
  t.mock.method(mongoose.connection, 'transaction', work => work({}));
  t.mock.method(Room.collection, 'updateMany', async () => ({ matchedCount: 1 }));
  const edit = room => new Promise(resolve => updateSlot({ params: { id: offeringId, slotId }, body: { room } }, {
    status(code) { this.code = code; return this; },
    json(body) { resolve({ status: this.code, body }); return this; },
  }));
  const search = async () => (await (await fetch(base + '/availability?term=' + TERM_ID
    + '&day=Sunday&mode=custom&startTime=08:00&endTime=10:00&roomType=Tutorial%20Room', { headers })).json())
    .rooms.map(room => room.code);
  assert.ok(!(await search()).includes('C3-201'));
  for (const [room, reason] of [
    ['CSEN1001-1-tutorial', /physical room/],
    ['C7-205', /enough recorded seats/],
    ['D4.101', /requires a Tutorial Room/],
    ['C7.204', /already occupied/],
  ]) {
    const result = await edit(room);
    assert.equal(result.status, 400);
    assert.match(result.body.message, reason);
  }
  const edited = await edit('C7-203');
  assert.equal(edited.status, 200);
  assert.equal(record.roomId, 'next');
  assert.equal(record.room, 'C7-203');
  const available = await search();
  assert.ok(available.includes('C3-201'));
  assert.ok(!available.includes('C7-203'));
});