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

async function loadPublishedSlots(termId) {
  const offerings = await CourseOffering.find({ term: termId, isPublished: true }).select('slots').lean();
  const slotIds = offerings.flatMap((offering) => offering.slots || []);
  if (slotIds.length === 0) return [];
  return Slot.find({ _id: { $in: slotIds } }).select('day startTime endTime room').lean();
}

const termSummary = (term) => ({ id: term._id, name: `${term.season} ${term.academicYear}` });
const loadRooms = () => Room.find().select('code building roomType capacity').sort({ code: 1 }).lean();
const roomSummary = (room) => ({
  id: room._id,
  code: room.code,
  building: room.building,
  roomType: room.roomType,
  capacity: room.capacity ?? null,
});

async function getRooms(_req, res) {
  try {
    const rooms = await loadRooms();
    return res.json({ rooms: rooms.map(roomSummary) });
  } catch (error) {
    return sendError(res, error, 'Could not load the room inventory');
  }
}

// ============================================================
// GET /api/rooms/slot-options?term=
// The days and teaching slots a user can choose from the term's published offerings.
// ============================================================
async function getSlotOptions(req, res) {
  try {
    const term = await loadTerm(req.query.term);
    const slots = await loadPublishedSlots(term._id);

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

    const slots = await loadPublishedSlots(term._id);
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
            ? 'This term has no teaching slots on published course offerings'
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
    const occupied = occupiedRoomCodes(slots, { day, startTime: period.startTime, endTime: period.endTime });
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
