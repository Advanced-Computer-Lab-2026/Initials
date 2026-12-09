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
  availableRooms,
  isStudyDay,
} = require('../utils/roomAvailability');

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

async function loadTimetable(termId) {
  const offerings = await CourseOffering.find({ term: termId }).select('slots isPublished').lean();
  const slotIds = offerings.flatMap((offering) => offering.slots || []);
  const publishedIds = new Set(offerings.filter((offering) => offering.isPublished === true)
    .flatMap((offering) => offering.slots || []).map(String));
  const slots = slotIds.length ? await Slot.find({ _id: { $in: slotIds } }).select('day startTime endTime room').lean() : [];
  return { slots, publishedSlots: slots.filter((slot) => publishedIds.has(String(slot._id))) };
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
    const term = await loadTerm(req.query.term);
    const { slots } = await loadTimetable(term._id);

    return res.status(200).json({
      term: termSummary(term),
      days: STUDY_DAYS,
      slots: buildSlotOptions(slots),
    });
  } catch (error) {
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
    const term = await loadTerm(req.query.term);

    const { date } = req.query;
    let { day } = req.query;
    if (date !== undefined) {
      if (req.query.day !== undefined) throw new RequestError(400, 'Choose either a date or a weekday');
      day = dateToStudyDay(date);
      if (!day) throw new RequestError(400, `Choose a valid date on a study day (${STUDY_DAYS.join(', ')})`);
    } else if (!isStudyDay(day)) {
      throw new RequestError(400, `Choose a day: ${STUDY_DAYS.join(', ')}`);
    }

    const { slots, publishedSlots } = await loadTimetable(term._id);
    const options = buildSlotOptions(slots);
    let selectedSlots;
    let period;
    const customStart = req.query.startTime;
    const customEnd = req.query.endTime;

    if (customStart !== undefined || customEnd !== undefined) {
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

    const rooms = await loadRooms();
    const occupied = occupiedRoomCodes(publishedSlots, { day, startTime: period.startTime, endTime: period.endTime });
    const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const building = typeof req.query.building === 'string' ? req.query.building.trim() : '';
    if (building && !buildings.includes(building)) throw new RequestError(400, 'Choose a building from the room inventory');
    const scopedRooms = building ? rooms.filter((room) => room.building === building) : rooms;
    const available = availableRooms(scopedRooms, occupied);

    return res.status(200).json({
      term: termSummary(term),
      day,
      date: date ?? null,
      slot: selectedSlots.length === 1 ? selectedSlots[0] : null,
      slots: selectedSlots,
      period,
      building: building || null,
      buildings,
      totalRooms: scopedRooms.length,
      occupiedCount: scopedRooms.length - available.length,
      rooms: available.map(roomSummary),
    });
  } catch (error) {
    return sendError(res, error, 'Could not check room availability');
  }
}

module.exports = { getRooms, getSlotOptions, getRoomAvailability };
