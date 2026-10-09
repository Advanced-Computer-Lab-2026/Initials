const User = require('../models/User');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const { TEACHING_ROLES } = require('../utils/roles');
require('../models/Course');
require('../models/Term');
require('../models/Slot');

// Moves data saved before teaching assistants and instructors had their own roles.
// Safe to run on every start: once nothing is left to change it does nothing.
async function migrateStaffRoles() {
  // The old 'advisor' role is now 'ta'. inAdvisingSystem is left as it was, so everyone
  // who was advising still is, and their advising history is untouched.
  const users = await User.updateMany({ role: 'advisor' }, { $set: { role: 'ta' } });
  // Directory entries from before staffType existed were all lecturers.
  const directory = await Instructor.updateMany({ staffType: { $exists: false } }, { $set: { staffType: 'dr' } });
  // Earlier versions of password reset stored their data under other field names; those are
  // gone from the model, so the leftovers are removed. The driver is used directly because the schema no longer knows them.
  await User.collection.updateMany(
    { $or: [{ resetOtpHash: { $exists: true } }, { resetOtpExpires: { $exists: true } }, { resetOtpAttempts: { $exists: true } }, { resetTokenHash: { $exists: true } }, { resetTokenExpires: { $exists: true } }] },
    { $unset: { resetOtpHash: '', resetOtpExpires: '', resetOtpAttempts: '', resetTokenHash: '', resetTokenExpires: '' } }
  );
  return { usersUpdated: users.modifiedCount, directoryUpdated: directory.modifiedCount };
}

// Gives every 'dr' and 'ta' account an entry in the teaching directory, so they can be
// chosen for a course offering. The account is the source of truth for name and type.
async function syncTeachingDirectory() {
  const staff = await User.find({ role: { $in: TEACHING_ROLES } }).select('fullName email role').lean();
  if (staff.length === 0) return 0;
  await Instructor.bulkWrite(staff.map((user) => ({
    updateOne: {
      filter: { email: user.email },
      update: { $set: { fullName: user.fullName || user.email, staffType: user.role } },
      upsert: true,
    },
  })));
  return staff.length;
}

// The courses a signed-in instructor or teaching assistant is on, each with the sessions they teach.
async function getTeachingFor(user) {
  const entry = await Instructor.findOne({ email: user.email }).select('_id').lean();
  if (!entry) return [];

  const offerings = await CourseOffering.find({ instructors: entry._id })
    .populate('course', 'courseCode name creditHours')
    .populate('term', 'season academicYear termStart')
    .populate('slots')
    .lean();

  return offerings
    .sort((a, b) => new Date(b.term?.termStart || 0) - new Date(a.term?.termStart || 0))
    .map((offering) => ({
      offeringId: offering._id,
      courseCode: offering.course?.courseCode || '',
      courseName: offering.course?.name || '',
      creditHours: offering.course?.creditHours ?? null,
      term: offering.term ? `${offering.term.season} ${offering.term.academicYear}` : '',
      isPublished: !!offering.isPublished,
      sessions: (offering.slots || [])
        .filter((slot) => String(slot.instructor || '') === String(entry._id))
        .map((slot) => ({
          id: slot._id,
          type: slot.type,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room,
        })),
    }));
}

module.exports = { migrateStaffRoles, syncTeachingDirectory, getTeachingFor };
