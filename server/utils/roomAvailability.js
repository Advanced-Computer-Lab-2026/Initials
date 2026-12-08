// ============================================================
// Feature 02: Room Availability. Pure rules, so they can be tested without a database.
//
// There are no fixed slot definitions in the system: each offering's slots carry their
// own start and end times. A term's teaching slots are therefore the distinct
// start/end pairs in its published timetable, numbered in time order (Slot 1, Slot 2, ...).
// ============================================================

const { STUDY_DAYS, toMinutes } = require('./groupRules');

// Rooms are matched by code, ignoring case and surrounding spaces ("c7-204 " is "C7-204").
function normalizeRoomCode(code) {
  return String(code ?? '').trim().toUpperCase();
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

// Two time intervals overlap when startA < endB and startB < endA.
function intervalsOverlap(first, second) {
  return toMinutes(first.startTime) < toMinutes(second.endTime) && toMinutes(second.startTime) < toMinutes(first.endTime);
}

// Codes of rooms that have an assigned teaching slot on `day` overlapping `period`.
function occupiedRoomCodes(slots, { day, startTime, endTime }) {
  const occupied = new Set();
  for (const slot of slots) {
    if (slot?.day === day && slot.room && intervalsOverlap(slot, { startTime, endTime })) {
      occupied.add(normalizeRoomCode(slot.room));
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
  intervalsOverlap,
  occupiedRoomCodes,
  availableRooms,
  isStudyDay,
};
