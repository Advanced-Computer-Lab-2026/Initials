const mongoose = require('mongoose');
const Room = require('../models/Room');
const { normalizeRoomCode, intervalsOverlap } = require('../utils/roomAvailability');

const BUILDING_CATEGORIES = ['A', 'B', 'C', 'D'];
const ROOM_TYPES = ['Lecture Hall', 'Tutorial Room', 'Lab Room'];
const SESSION_ROOM_TYPES = { lecture: 'Lecture Hall', tutorial: 'Tutorial Room', lab: 'Lab Room' };
const TYPE_ALIASES = {
  'lecture hall': 'Lecture Hall',
  classroom: 'Tutorial Room',
  'tutorial room': 'Tutorial Room',
  laboratory: 'Lab Room',
  lab: 'Lab Room',
  'lab room': 'Lab Room',
};

const roomTypeOf = room => TYPE_ALIASES[String(room.roomType).trim().toLowerCase()] ?? null;

function buildingCategoryOf(room) {
  for (const value of [room.buildingCategory, room.building, room.code]) {
    const match = /^([ABCD])(?:$|\d|\s+\d)/i.exec(String(value ?? '').trim());
    if (match) return match[1].toUpperCase();
  }
  return null;
}

function indexRooms(rooms) {
  const byCode = new Map();
  for (const room of rooms) {
    const code = normalizeRoomCode(room.code);
    byCode.set(code, byCode.has(code) ? null : room);
  }
  return { byCode, byId: new Map(rooms.map(room => [String(room._id), room])), rooms };
}

function resolveAssignedRoom(slot, inventory) {
  if (slot.roomId) return inventory.byId.get(String(slot.roomId?._id ?? slot.roomId));
  return inventory.byCode.get(normalizeRoomCode(slot.room));
}

function compatibleRoom(slot, room) {
  return roomTypeOf(room) === SESSION_ROOM_TYPES[slot.type]
    && Number.isFinite(room.capacity) && room.capacity >= slot.capacity;
}

function availableRoomFor(slot, inventory, occupied) {
  const free = room => compatibleRoom(slot, room) && !occupied.some(other =>
    other.day === slot.day && String(resolveAssignedRoom(other, inventory)?._id) === String(room._id)
      && intervalsOverlap(other, slot));
  const preferred = resolveAssignedRoom(slot, inventory);
  if (preferred && free(preferred)) return preferred;
  return inventory.rooms.filter(free)
    .sort((a, b) => a.capacity - b.capacity || a.code.localeCompare(b.code, undefined, { numeric: true }))[0];
}

function roomAssignmentProblem(slot, room) {
  if (!room) return 'Select a physical room from the room inventory.';
  if (roomTypeOf(room) !== SESSION_ROOM_TYPES[slot.type]) {
    return 'A ' + slot.type + ' requires a ' + SESSION_ROOM_TYPES[slot.type] + '.';
  }
  if (!Number.isFinite(room.capacity) || room.capacity < slot.capacity) {
    return room.code + ' does not have enough recorded seats for this session.';
  }
  return null;
}

function loadRoomInventory(session) {
  return Room.find().select('code building buildingCategory roomType capacity').session(session ?? null).lean();
}

// Updating the same inventory records serializes overlapping allocation transactions
// even when the requests are handled by different server processes.
async function withRoomWrite(roomIds, work) {
  return mongoose.connection.transaction(async session => {
    const query = roomIds ? { _id: { $in: roomIds } } : {};
    await Room.collection.updateMany(query, { $inc: { assignmentRevision: 1 } }, { session });
    return work(session);
  });
}

module.exports = {
  BUILDING_CATEGORIES, ROOM_TYPES, SESSION_ROOM_TYPES, roomTypeOf, buildingCategoryOf,
  indexRooms, resolveAssignedRoom, availableRoomFor, roomAssignmentProblem, loadRoomInventory, withRoomWrite,
};