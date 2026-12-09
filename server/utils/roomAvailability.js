// ============================================================
// Feature 02: Room Availability. Pure rules, so they can be tested without a database.
//
// There are no fixed slot definitions in the system: each offering's slots carry their
// own start and end times. A term's teaching slots are therefore the distinct
// start/end pairs on its published course offerings, numbered in time order (Slot 1, Slot 2, ...).
// ============================================================

const { STUDY_DAYS, toMinutes } = require('./groupRules');

// Match inventory and timetable codes even when their separators differ.
function normalizeRoomCode(code) {
  return String(code ?? '').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
}

// [{ startTime, endTime }] -> [{ number, label, startTime, endTime }], one per distinct time pair.
function buildSlotOptions(slots) {
  const byTimes = new Map();
  for (const slot of slots) {
    if (!slot?.startTime || !slot?.endTime) continue;
    byTimes.set(`${slot.startTime}-${slot.endTime}`, { startTime: slot.startTime, endTime: slot.endTime });
  }

  return [...byTimes.values()]
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime) || toMinutes(a.endTime) - toMinutes(b.endTime))
    .map((times, index) => ({
      number: index + 1,
      label: `Slot ${index + 1}`,
      ...times,
    }));
}

function consecutiveSlotRange(options, startNumber, count) {
  const startIndex = options.findIndex((option) => option.number === startNumber);
  if (startIndex < 0 || !Number.isInteger(count) || count < 1) return null;
  const selected = options.slice(startIndex, startIndex + count);
  if (selected.length !== count) return null;
  for (let index = 1; index < selected.length; index += 1) {
    if (toMinutes(selected[index - 1].endTime) !== toMinutes(selected[index].startTime)) return null;
  }
  return selected;
}

const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function validTimeRange(startTime, endTime) {
  return TIME_RE.test(startTime || '') && TIME_RE.test(endTime || '') && toMinutes(startTime) < toMinutes(endTime);
}

function dateToStudyDay(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const day = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parsed.getUTCDay()];
  return isStudyDay(day) ? day : null;
}

// Two time intervals overlap when startA < endB and startB < endA.
function intervalsOverlap(first, second) {
  return toMinutes(first.startTime) < toMinutes(second.endTime) && toMinutes(second.startTime) < toMinutes(first.endTime);
}

// Codes of rooms that have an assigned teaching slot on `day` overlapping `period`.
function occupiedRoomCodes(slots, { day, startTime, endTime }) {
  const occupied = new Set();
  for (const slot of slots) {
    if (slot?.day === day && slot.room && intervalsOverlap(slot, { startTime, endTime })) {
      const code = normalizeRoomCode(slot.room);
      if (code) occupied.add(code);
    }
  }
  return occupied;
}

// Every room in the inventory whose code isn't occupied. A room with no assigned slot at all is included.
function availableRooms(rooms, occupied) {
  return rooms.filter((room) => !occupied.has(normalizeRoomCode(room.code)));
}

const isStudyDay = (day) => STUDY_DAYS.includes(day);

module.exports = {
  STUDY_DAYS,
  normalizeRoomCode,
  buildSlotOptions,
  consecutiveSlotRange,
  validTimeRange,
  dateToStudyDay,
  intervalsOverlap,
  occupiedRoomCodes,
  availableRooms,
  isStudyDay,
};
