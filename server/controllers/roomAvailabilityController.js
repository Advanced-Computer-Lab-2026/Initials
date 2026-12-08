const mongoose = require('mongoose');
const Room = require('../models/Room');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const {
  STUDY_DAYS,
  buildSlotOptions,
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

// The teaching slots of the term's published course offerings: the term's timetable.
async function loadPublishedSlots(termId) {
  const offerings = await CourseOffering.find({ term: termId, isPublished: true }).select('slots').lean();
  const slotIds = offerings.flatMap((offering) => offering.slots || []);
  if (slotIds.length === 0) return [];
  return Slot.find({ _id: { $in: slotIds } }).select('day startTime endTime room').lean();
}

const termSummary = (term) => ({ id: term._id, name: `${term.season} ${term.academicYear}` });

// ============================================================
// GET /api/rooms/slot-options?term=
// The days and teaching slots a user can choose for the term. Slot times come from the
// term's published timetable, so they always match what is actually taught.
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
//   2. find the term's published teaching slots on that day overlapping the slot's times,
//   3. collect their rooms into an occupied set,
//   4. return every inventory room not in that set (rooms never used for teaching included).
// It reports timetable availability only: it does not book or unlock a room.
// ============================================================
async function getRoomAvailability(req, res) {
  try {
    const term = await loadTerm(req.query.term);

    const { day } = req.query;
    if (!isStudyDay(day)) {
      throw new RequestError(400, `Choose a day: ${STUDY_DAYS.join(', ')}`);
    }

    const slots = await loadPublishedSlots(term._id);
    const options = buildSlotOptions(slots);
    const slotNumber = Number(req.query.slot);
    const selected = options.find((option) => option.number === slotNumber);
    if (!selected) {
      throw new RequestError(
        400,
        options.length === 0
          ? 'This term has no published timetable yet, so it has no slots to choose from'
          : `Choose a slot from 1 to ${options.length}`
      );
    }

    const rooms = await Room.find().select('code building roomType capacity').sort({ code: 1 }).lean();
    const occupied = occupiedRoomCodes(slots, { day, startTime: selected.startTime, endTime: selected.endTime });
    const available = availableRooms(rooms, occupied);

    return res.status(200).json({
      term: termSummary(term),
      day,
      slot: selected,
      totalRooms: rooms.length,
      occupiedCount: rooms.length - available.length,
      rooms: available.map((room) => ({
        id: room._id,
        code: room.code,
        building: room.building,
        roomType: room.roomType,
        capacity: room.capacity ?? null,
      })),
    });
  } catch (error) {
    return sendError(res, error, 'Could not check room availability');
  }
}

module.exports = { getSlotOptions, getRoomAvailability };
