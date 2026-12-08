const User = require('../models/User');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const { TEACHING_ROLES } = require('../utils/roles');
const Term = require('../models/Term');
const Course = require('../models/Course');
const { SUMMER_ROUNDS } = require('../utils/termRules');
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

// Summer used to be one season; it is now two rounds. Safe to run on every start.
// The driver is used directly because 'Summer' is no longer a value the models accept.
async function migrateSummerRounds() {
  // An existing Summer term becomes the first round.
  const terms = await Term.collection.updateMany({ season: 'Summer' }, { $set: { season: SUMMER_ROUNDS[0] } });
  // A course that was offered in Summer is offered in both rounds.
  await Course.collection.updateMany({ offeringSeason: { $type: 'string', $eq: 'Summer' } }, { $set: { offeringSeason: SUMMER_ROUNDS } });
  const courses = await Course.collection.updateMany({ offeringSeason: 'Summer' }, { $addToSet: { offeringSeason: { $each: SUMMER_ROUNDS } } });
  await Course.collection.updateMany({ offeringSeason: 'Summer' }, { $pull: { offeringSeason: 'Summer' } });
  return { termsUpdated: terms.modifiedCount, coursesUpdated: courses.modifiedCount };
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
    .populate('term', 'season academicYear termStart termEnd isCurrent')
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
      isCurrentTerm: offering.term?.isCurrent === true,
      termStart: offering.term?.termStart,
      termEnd: offering.term?.termEnd,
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

module.exports = { migrateStaffRoles, migrateSummerRounds, syncTeachingDirectory, getTeachingFor };
