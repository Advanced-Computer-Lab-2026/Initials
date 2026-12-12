const mongoose = require('mongoose');
const Room = require('../models/Room');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const {
  STUDY_DAYS,
  buildSlotOptions,
  consecutiveSlotRange,
  validTimeRange,
  dateToStudyDay,
  normalizeRoomCode,
  occupiedRoomCodes,
  intervalsOverlap,
  availableRooms,
  isStudyDay,
} = require('../utils/roomAvailability');
const {
  BUILDING_CATEGORIES, ROOM_TYPES, roomTypeOf, buildingCategoryOf, indexRooms, resolveAssignedRoom,
} = require('../services/physicalRooms');

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendError(res, error, fallback) {
  if (error instanceof RequestError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error(`${fallback}:`, error.name, error.message);
  return res.status(500).json({ message: `${fallback}. Try again.` });
}

async function loadTerm(termId) {
  if (typeof termId !== 'string' || !mongoose.isObjectIdOrHexString(termId)) {
    throw new RequestError(400, 'Choose a valid term');
  }
  const term = await Term.findById(termId).select('season academicYear').lean();
  if (!term) {
    throw new RequestError(404, 'Term not found');
  }
  return term;
}

function parseDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RequestError(400, 'Choose a valid date');
  }
  const start = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) {
    throw new RequestError(400, 'Choose a valid date');
  }
  return start;
}

async function resolveDate(date) {
  const start = parseDate(date);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  const terms = await Term.find({ termStart: { $lt: end }, termEnd: { $gte: start } })
    .select('season academicYear termStart teachingStart teachingEnd isCurrent').lean();
  const teaching = term => term.teachingStart && term.teachingEnd
    && term.teachingStart < end && term.teachingEnd >= start;
  terms.sort((a, b) => Number(Boolean(teaching(b))) - Number(Boolean(teaching(a)))
    || Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent))
    || b.termStart - a.termStart || String(a._id).localeCompare(String(b._id)));
  if (!terms.length) throw new RequestError(404, 'No academic semester covers this date. Choose another date.');
  const day = start.toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });
  return { term: terms[0], day, teaching: Boolean(teaching(terms[0])) };
}

function afterHours(options) {
  const lastEnd = options.reduce((latest, slot) => slot.endTime > latest ? slot.endTime : latest, '');
  return lastEnd ? { label: 'After teaching hours', startTime: lastEnd, endTime: '24:00' } : null;
}

function hasRoomSchedule(slots, rooms) {
  const inventory = indexRooms(rooms);
  return slots.some(slot => isStudyDay(slot.day) && validTimeRange(slot.startTime, slot.endTime)
    && resolveAssignedRoom(slot, inventory));
}

function physicalRoomSummary(room) {
  return { ...roomSummary(room), building: buildingCategoryOf(room), roomType: roomTypeOf(room) };
}
async function loadRegisteredRooms() {
  return (await Room.find().select('code building buildingCategory roomType capacity').lean())
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

function preferences(rooms) {
  const distinct = key => [...new Set(rooms.map(room => room[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return {
    buildings: distinct('building'),
    roomTypes: distinct('roomType'),
    capacities: [...new Set(rooms.map(room => room.capacity).filter(Number.isFinite))].sort((a, b) => a - b),
  };
}

async function loadTimetable(termId) {
  const offerings = await CourseOffering.find({ term: termId }).select('slots isPublished').lean();
  const slotIds = offerings.flatMap((offering) => offering.slots || []);
  const publishedIds = new Set(offerings.filter((offering) => offering.isPublished === true)
    .flatMap((offering) => offering.slots || []).map(String));
  const slots = slotIds.length ? await Slot.find({ _id: { $in: slotIds } }).select('day startTime endTime room roomId').lean() : [];
  return {
    slots,
    publishedSlots: slots.filter((slot) => publishedIds.has(String(slot._id))),
    missingSlotCount: Math.max(0, new Set(slotIds.map(String)).size - slots.length),
  };
}

const termSummary = (term) => ({ id: term._id, name: `${term.season} ${term.academicYear}` });
async function loadRooms() {
  const [inventory, timetableCodes] = await Promise.all([
    Room.find().select('code building roomType capacity').lean(),
    Slot.distinct('room'),
  ]);
  return mergeTimetableRooms(inventory, timetableCodes);
}
const roomSummary = (room) => ({
  id: room._id,
  code: room.code,
  building: room.building,
  roomType: room.roomType,
  capacity: room.capacity ?? null,
});

function mergeTimetableRooms(inventory, timetableCodes) {
  const rooms = new Map();
  for (const room of inventory) {
    const key = normalizeRoomCode(room.code);
    if (key && !rooms.has(key)) rooms.set(key, room);
  }
  for (const code of timetableCodes) {
    // Demo schedules generate labels such as CSEN202-1-lab instead of physical room codes.
    if (/^(?:[a-z]+\d+|TEST)-\d+-(lecture|tutorial|lab)$/i.test(code?.trim())) continue;
    const key = normalizeRoomCode(code);
    if (key && !rooms.has(key)) rooms.set(key, { _id: 'timetable:' + key, code: code.trim(), building: '', roomType: '' });
  }
  return [...rooms.values()].sort((first, second) => first.code.localeCompare(second.code, undefined, { numeric: true }));
}

async function getRooms(req, res) {
  try {
    if (req.query.term) await loadTerm(req.query.term);
    if (req.query.inventory === 'physical') {
      return res.json({ rooms: (await loadRegisteredRooms()).map(physicalRoomSummary) });
    }
    const rooms = await loadRooms();
    return res.json({ rooms: rooms.map(roomSummary) });
  } catch (error) {
    return sendError(res, error, 'Could not load the room inventory');
  }
}

// ============================================================
// GET /api/rooms/slot-options?term=
// Keep the term's time choices stable when an offering is published or unpublished.
// ============================================================
async function getSlotOptions(req, res) {
  try {
    if (req.query.date !== undefined) {
      const { term, day } = await resolveDate(req.query.date);
      const [{ slots }, rooms] = await Promise.all([loadTimetable(term._id), loadRegisteredRooms()]);
      const options = buildSlotOptions(slots);
      return res.json({ term: termSummary(term), day, slots: options, afterHours: afterHours(options), ...preferences(rooms) });
    }
    const term = await loadTerm(req.query.term);
    const [{ slots }, rooms] = await Promise.all([loadTimetable(term._id), loadRegisteredRooms()]);

    return res.status(200).json({
      term: termSummary(term),
      days: STUDY_DAYS,
      slots: buildSlotOptions(slots),
      hasSchedule: hasRoomSchedule(slots, rooms),
      afterHoursByDay: Object.fromEntries(STUDY_DAYS.map(day => [
        day, afterHours(buildSlotOptions(slots.filter(slot => slot.day === day))),
      ])),
      ...preferences(rooms),
      buildings: BUILDING_CATEGORIES,
      roomTypes: ROOM_TYPES,
    });  } catch (error) {
    return sendError(res, error, 'Could not load the slot options');
  }
}

// ============================================================
// GET /api/rooms/availability?term=&day=&slot=
// Rooms with no assigned academic slot in the term on that day and slot:
//   1. resolve the term, day and slot number,
//   2. find the term's published offering slots overlapping the selected times that day,
//   3. collect their rooms into an occupied set,
//   4. return every inventory room not in that set (rooms never used for teaching included).
// It reports timetable availability only: it does not book or unlock a room.
// ============================================================
async function getRoomAvailability(req, res) {
  try {
    const { date } = req.query;
    const byDate = date !== undefined && req.query.term === undefined;
    const semesterSearch = date === undefined && req.query.mode !== undefined;
    if (semesterSearch && !['slots', 'custom', 'afterHours'].includes(req.query.mode)) {
      throw new RequestError(400, 'Choose academic slots, custom time, or after teaching hours');
    }
    const context = byDate ? await resolveDate(date) : null;
    const term = context?.term ?? await loadTerm(req.query.term);
    let { day } = req.query;
    if (byDate) {
      if (day !== undefined) throw new RequestError(400, 'Choose either a date or a weekday');
      day = context.day;
    } else if (date !== undefined) {
      if (req.query.day !== undefined) throw new RequestError(400, 'Choose either a date or a weekday');
      day = dateToStudyDay(date);
      if (!day) throw new RequestError(400, `Choose a valid date on a study day (${STUDY_DAYS.join(', ')})`);
    } else if (!isStudyDay(day)) {
      throw new RequestError(400, `Choose a day: ${STUDY_DAYS.join(', ')}`);
    }

    const { slots, publishedSlots, missingSlotCount } = await loadTimetable(term._id);
    const options = buildSlotOptions(slots);
    const rooms = await (byDate || semesterSearch ? loadRegisteredRooms() : loadRooms());
    if (semesterSearch && missingSlotCount) {
      throw new RequestError(409, 'The semester timetable references missing sessions. Ask the timetable team to check the assignments.');
    }
    if (semesterSearch && !hasRoomSchedule(slots, rooms)) {
      throw new RequestError(409, 'No room assignments are recorded for this semester. Choose another semester.');
    }
    let selectedSlots;
    let period;
    const customStart = req.query.startTime;
    const customEnd = req.query.endTime;

    if ((byDate || semesterSearch) && req.query.mode === 'afterHours') {
      period = afterHours(semesterSearch ? buildSlotOptions(slots.filter(slot => slot.day === day)) : options);
      if (!period) throw new RequestError(400, 'No teaching hours are recorded for this weekday');
      selectedSlots = [];
    } else if (semesterSearch ? req.query.mode === 'custom' : customStart !== undefined || customEnd !== undefined) {
      if (!validTimeRange(customStart, customEnd)) {
        throw new RequestError(400, 'Choose a valid start and end time, with the end after the start');
      }
      period = { label: 'Custom time', startTime: customStart, endTime: customEnd };
      selectedSlots = [];
    } else {
      const slotNumber = Number(req.query.startSlot ?? req.query.slot);
      const count = req.query.slotCount === undefined ? 1 : Number(req.query.slotCount);
      selectedSlots = consecutiveSlotRange(options, slotNumber, count);
      if (!selectedSlots) {
        throw new RequestError(
          400,
          options.length === 0
            ? 'This term has no teaching slots'
            : count === 1 && !options.some((option) => option.number === slotNumber)
              ? `Choose a slot from 1 to ${options.length}`
            : 'Choose a valid starting slot and a range of consecutive teaching slots'
        );
      }
      period = {
        label: selectedSlots.length === 1
          ? selectedSlots[0].label
          : `${selectedSlots[0].label}–${selectedSlots[selectedSlots.length - 1].label}`,
        startTime: selectedSlots[0].startTime,
        endTime: selectedSlots[selectedSlots.length - 1].endTime,
      };
    }

    let occupied;
    if (semesterSearch) {
      const inventory = indexRooms(rooms);
      const relevant = slots.filter(slot => slot.day === day &&
        (!validTimeRange(slot.startTime, slot.endTime) || intervalsOverlap(slot, period)));
      const unresolved = relevant.filter(slot => !validTimeRange(slot.startTime, slot.endTime)
        || !resolveAssignedRoom(slot, inventory));
      if (unresolved.length) {
        throw new RequestError(409, unresolved.length + ' scheduled session(s) in this time range have unresolved room or time data. Choose another time or ask the timetable team to check the assignments.');
      }
      occupied = new Set(relevant.map(slot => String(resolveAssignedRoom(slot, inventory)._id)));
    } else {
      occupied = occupiedRoomCodes(byDate && !context.teaching ? [] : publishedSlots,
        { day, startTime: period.startTime, endTime: period.endTime });
    }

    const { buildings, roomTypes } = semesterSearch
      ? { buildings: BUILDING_CATEGORIES, roomTypes: ROOM_TYPES } : preferences(rooms);
    const building = typeof req.query.building === 'string' ? req.query.building.trim() : '';
    const roomType = typeof req.query.roomType === 'string' ? req.query.roomType.trim() : '';
    const minimum = req.query.minCapacity;
    const minCapacity = minimum === undefined ? null : Number(minimum);
    if (building && !buildings.includes(building)) throw new RequestError(400, 'Choose a building from the room inventory');
    if (roomType && !roomTypes.includes(roomType)) throw new RequestError(400, 'Choose a room type from the room inventory');
    if (minimum !== undefined && (typeof minimum !== 'string' || !/^\d+$/.test(minimum)
      || !Number.isSafeInteger(minCapacity) || minCapacity < 1)) {
      throw new RequestError(400, 'Minimum seats must be a positive whole number');
    }
    const scopedRooms = rooms.filter(room => (!building || (semesterSearch ? buildingCategoryOf(room) : room.building) === building)
      && (!roomType || (semesterSearch ? roomTypeOf(room) : room.roomType) === roomType)
      && (minCapacity === null || (Number.isFinite(room.capacity) && room.capacity >= minCapacity)));
    const available = semesterSearch ? scopedRooms.filter(room => !occupied.has(String(room._id)))
      : availableRooms(scopedRooms, occupied);

    return res.status(200).json({
      term: termSummary(term),
      day,
      date: date ?? null,
      slot: selectedSlots.length === 1 ? selectedSlots[0] : null,
      slots: selectedSlots,
      period,
      building: building || null,
      roomType: roomType || null,
      minCapacity,
      buildings,
      totalRooms: scopedRooms.length,
      occupiedCount: scopedRooms.length - available.length,
      rooms: available.map(semesterSearch ? physicalRoomSummary : roomSummary),
    });
  } catch (error) {
    return sendError(res, error, 'Could not check room availability');
  }
}

module.exports = { getRooms, getSlotOptions, getRoomAvailability };
