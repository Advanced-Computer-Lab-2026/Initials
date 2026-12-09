// Room inventory for Feature 02: Room Availability.
// Run with: node seed/seedRooms.js
//
// Only ADDS rooms: a room whose code already exists is skipped, never changed, and no
// other collection (slots, offerings, schedules) is touched. The first five rooms are the
// real room codes already used by teaching slots; the rest are campus rooms with no
// teaching slot yet.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Room = require('../models/Room');

const ROOMS = [
  // Already used by teaching slots.
  { code: 'C7-204', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'C7-205', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'D4.101', building: 'D4', roomType: 'Lab', capacity: 30 },
  { code: 'D4.103', building: 'D4', roomType: 'Lab', capacity: 30 },
  { code: 'H19', building: 'Lecture halls', roomType: 'Lecture hall', capacity: 250 },
  // No teaching slot yet.
  { code: 'H1', building: 'Lecture halls', roomType: 'Lecture hall', capacity: 300 },
  { code: 'H2', building: 'Lecture halls', roomType: 'Lecture hall', capacity: 300 },
  { code: 'H12', building: 'Lecture halls', roomType: 'Lecture hall', capacity: 250 },
  { code: 'H13', building: 'Lecture halls', roomType: 'Lecture hall', capacity: 250 },
  { code: 'C7-201', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'C7-202', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'C7-203', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'C7-206', building: 'C7', roomType: 'Classroom', capacity: 40 },
  { code: 'C5-101', building: 'C5', roomType: 'Classroom', capacity: 35 },
  { code: 'C5-102', building: 'C5', roomType: 'Classroom', capacity: 35 },
  { code: 'C5-103', building: 'C5', roomType: 'Classroom', capacity: 35 },
  { code: 'C3-201', building: 'C3', roomType: 'Classroom', capacity: 45 },
  { code: 'C3-202', building: 'C3', roomType: 'Classroom', capacity: 45 },
  { code: 'D4.102', building: 'D4', roomType: 'Lab', capacity: 30 },
  { code: 'D4.104', building: 'D4', roomType: 'Lab', capacity: 30 },
  { code: 'D3.201', building: 'D3', roomType: 'Lab', capacity: 25 },
  { code: 'D3.202', building: 'D3', roomType: 'Lab', capacity: 25 },
];

async function seed() {
  await connectDB();

  let added = 0;
  for (const room of ROOMS) {
    // $setOnInsert: create the room if its code is new; an existing room is left exactly as it is.
    const result = await Room.updateOne({ code: room.code }, { $setOnInsert: room }, { upsert: true });
    if (result.upsertedCount > 0) added += 1;
  }

  console.log(`Room inventory: ${added} rooms added, ${ROOMS.length - added} already existed and were left unchanged.`);
}

seed()
  .catch((error) => {
    console.error('Seeding rooms failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
