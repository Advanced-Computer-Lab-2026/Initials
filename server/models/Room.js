const mongoose = require('mongoose');

const ROOM_TYPES = ['Lecture Hall', 'Tutorial Room', 'Lab Room', 'Lecture hall', 'Classroom', 'Lab'];

// Room inventory (Feature 02: Room Availability). Every room the campus has, including
// rooms with no teaching slot. Slot.room holds the same code as text.
const roomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    building: { type: String, required: true, trim: true },
    buildingCategory: { type: String, enum: ['A', 'B', 'C', 'D'] },
    roomType: { type: String, enum: ROOM_TYPES, required: true },
    capacity: { type: Number, min: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Room', roomSchema);
module.exports.ROOM_TYPES = ROOM_TYPES;
