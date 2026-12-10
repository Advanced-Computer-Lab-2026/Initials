// Feature 5: team evaluation scheduling.
// Course staff (dr/ta of the offering) create evaluations; a team leader registers the team,
// sees the slots where everybody is free and books one.
const mongoose = require('mongoose');
const EvaluationEvent = require('../models/EvaluationEvent');
const EvaluationSlot = require('../models/EvaluationSlot');
const EvaluationTeam = require('../models/EvaluationTeam');
const EvaluationMember = require('../models/EvaluationMember');
const StudentSchedule = require('../models/StudentSchedule');
const Student = require('../models/Student');
const User = require('../models/User');
const Instructor = require('../models/Instructor');
const CourseOffering = require('../models/CourseOffering');
const CourseProject = require('../models/CourseProject');
const { notifyMany } = require('../services/notificationService');
const { TEACHING_ROLES } = require('../utils/roles');
const {
  evaluationError, isId, same, offeringTaughtBy, enrolledStudentIds,
  generateSlotTimes, removeRoomClashes, slotStatesForTeam, bookSlot, cancelBooking, suggestTimesForTeam,
} = require('../services/evaluationScheduling');

const isStaff = (user) => TEACHING_ROLES.includes(user.role);
const cairo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const when = (slot) => `${cairo.format(slot.start)} in ${slot.room}`;

function sendError(res, error, fallback) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  console.error(`${fallback}:`, error.message);
  return res.status(500).json({ message: fallback });
}

// The event, if it exists. Staff must teach its course; students must be enrolled in it.
async function loadEvent(req) {
  if (!isId(req.params.id)) throw evaluationError(400, 'Invalid evaluation id');
  const event = await EvaluationEvent.findById(req.params.id).populate({ path: 'courseOffering', populate: { path: 'course', select: 'courseCode name' } });
  if (!event || event.project) throw evaluationError(404, 'Evaluation not found');
  if (isStaff(req.user)) {
    await offeringTaughtBy(req.user, event.courseOffering._id);
  } else if (req.user.role === 'student') {
    const enrolled = await enrolledStudentIds(event.courseOffering);
    if (!enrolled.includes(String(req.user._id))) throw evaluationError(404, 'Evaluation not found');
  } else {
    throw evaluationError(403, 'Access denied for this role');
  }
  return event;
}

// The signed-in student's team in this event, with members, or null.
async function myTeam(event, userId) {
  const membership = await EvaluationMember.findOne({ event: event._id, student: userId }).lean();
  if (!membership) return null;
  return EvaluationTeam.findById(membership.team)
    .populate('members', 'fullName email studentId')
    .populate('slot', 'start end room');
}

const deadlinePassed = (event) => new Date() >= event.registrationDeadline || event.status !== 'Open';
// Slots the staff offered this team after cancelling its booking (only while it has no new booking).
const offeredTo = (team) => (team?.staffCancellation && !team.slot ? (team.staffCancellation.offeredSlots || []).map(String) : []);
// Before the deadline any free slot; after it, only one of the slots the staff offered.
const canBookSlot = (event, team, slotId) => !deadlinePassed(event) || offeredTo(team).includes(String(slotId));

// Slots where every member of the team is free, other than its current booking.
async function freeSlotsForTeam(event, team) {
  const members = await User.find({ _id: { $in: team.members } }).select('fullName').lean();
  return (await slotStatesForTeam(event, team, members)).filter((slot) => slot.status === 'free');
}

// Course staff (doctor and TAs) who teach the evaluation's course, plus whoever created it.
async function courseStaffIds(event) {
  const emails = await Instructor.find({ _id: { $in: event.courseOffering.instructors || [] } }).distinct('email');
  const staff = await User.find({ email: { $in: emails }, role: { $in: TEACHING_ROLES } }).distinct('_id');
  return [...new Set([...staff, event.createdBy].map(String))];
}

const REQUEST_AGAIN_MS = 24 * 60 * 60 * 1000; // a team can ask again after a day

async function staffTeam(req, event) {
  if (!isId(req.params.teamId)) throw evaluationError(400, 'Invalid team id');
  const team = await EvaluationTeam.findOne({ _id: req.params.teamId, event: event._id });
  if (!team) throw evaluationError(404, 'Team not found');
  return team;
}

// Checks the numbers and windows a staff member typed. Returns clean values.
function readSetup(body) {
const rooms = [...new Set((body.rooms || []).map((room) => String(room).trim()).filter(Boolean))];
const windows = Array.isArray(body.windows) ? body.windows : [];
if (rooms.length === 0) throw evaluationError(400, 'Add at least one room');
if (windows.length === 0) throw evaluationError(400, 'Add at least one day with a start and end time');
for (const window of windows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(window.date || '') || !/^\d{2}:\d{2}$/.test(window.startTime || '') || !/^\d{2}:\d{2}$/.test(window.endTime || '')) {
    throw evaluationError(400, 'Each day needs a date (YYYY-MM-DD) and start and end times (HH:mm)');
    }
    if (window.startTime >= window.endTime) throw evaluationError(400, `On ${window.date} the end time must be after the start time`);
}
return { rooms, windows: windows.map(({ date, startTime, endTime }) => ({ date, startTime, endTime })) };
}

// POST /api/evaluations  (course staff)
exports.createEvaluation = async (req, res) => {
try {
    const offering = await offeringTaughtBy(req.user, req.body.courseOfferingId);
    if (await CourseProject.exists({ courseOffering: offering._id, evaluationStart: { $type: 'date' } })) {
      throw evaluationError(409, 'Use the course project’s evaluation page to schedule its assigned teams.');
    }
    const title = String(req.body.title || '').trim();
    const slotMinutes = Number(req.body.slotMinutes);
    const minTeamSize = Number(req.body.minTeamSize);
    const maxTeamSize = Number(req.body.maxTeamSize);
    const registrationDeadline = new Date(req.body.registrationDeadline);
    if (!title) return res.status(400).json({ message: 'Title is required' });
    if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 240) return res.status(400).json({ message: 'Slot length must be 5 to 240 minutes' });
    if (!Number.isInteger(minTeamSize) || !Number.isInteger(maxTeamSize) || minTeamSize < 1 || maxTeamSize < minTeamSize) {
    return res.status(400).json({ message: 'Team size must be whole numbers, with the maximum at least the minimum' });
    }
    if (Number.isNaN(registrationDeadline.getTime()) || registrationDeadline <= new Date()) {
    return res.status(400).json({ message: 'The registration deadline must be in the future' });
    }
    const { rooms, windows } = readSetup(req.body);

    const candidates = generateSlotTimes({ windows, slotMinutes, rooms }).filter((slot) => slot.start > new Date());
    if (candidates.length === 0) return res.status(400).json({ message: 'These times produce no future slots. Check the dates and the slot length.' });
    const { usable, skipped } = await removeRoomClashes(candidates, offering.term);
    if (usable.length === 0) return res.status(409).json({ message: 'Every generated slot clashes with a class or another evaluation in those rooms' });

    const event = await EvaluationEvent.create({
    courseOffering: offering._id, term: offering.term, createdBy: req.user._id,
    title, slotMinutes, minTeamSize, maxTeamSize, rooms, windows, registrationDeadline,
    });
    await EvaluationSlot.insertMany(usable.map((slot) => ({ ...slot, event: event._id })));

    const students = await enrolledStudentIds(offering);
    await notifyMany(students, {
    type: 'evaluation-open',
    title: `${offering.course.courseCode}: ${title}`,
    message: `Evaluation slots are open. Register your team and book a slot before ${cairo.format(registrationDeadline)}.`,
    link: `/evaluations/${event._id}`,
    });

    return res.status(201).json({ message: 'Evaluation created', event, slotsCreated: usable.length, slotsSkipped: skipped, studentsNotified: students.length });
} catch (error) {
    return sendError(res, error, 'Could not create the evaluation');
}
};

// POST /api/evaluations/:id/slots  (course staff) - more days or rooms when teams find no common time.
exports.addSlots = async (req, res) => {
try {
    const event = await loadEvent(req);
    if (!isStaff(req.user)) return res.status(403).json({ message: 'Only course staff can add slots' });
    // After the deadline students can no longer book, so new slots would never be used.
    if (deadlinePassed(event)) return res.status(400).json({ message: `Registration closed on ${cairo.format(event.registrationDeadline)}. Teams can no longer book, so new slots can't be added.` });
    const { rooms, windows } = readSetup({ rooms: req.body.rooms?.length ? req.body.rooms : event.rooms, windows: req.body.windows });
    const candidates = generateSlotTimes({ windows, slotMinutes: event.slotMinutes, rooms }).filter((slot) => slot.start > new Date());
    const { usable, skipped } = await removeRoomClashes(candidates, event.term);
    if (usable.length === 0) return res.status(409).json({ message: 'No new slots: they are in the past or clash with classes or other evaluations' });
    await EvaluationSlot.insertMany(usable.map((slot) => ({ ...slot, event: event._id })));
    event.windows.push(...windows);
    event.rooms = [...new Set([...event.rooms, ...rooms])];
    await event.save();

    // Teams that asked for more slots: tell each one whose whole team is free in at least one of them.
    let teamsAnswered = 0;
    const waiting = await EvaluationTeam.find({ event: event._id, slot: null, slotRequest: { $ne: null } });
    for (const team of waiting) {
    const fits = await freeSlotsForTeam(event, team);
    if (fits.length === 0) continue;
    team.slotRequest = null;
    await team.save();
    teamsAnswered += 1;
    await notifyMany(team.members, {
        type: 'evaluation-slots-added',
        title: `${event.courseOffering.course.courseCode}: ${event.title}`,
        message: `The course staff added slots after your request. ${fits.length === 1 ? 'One time works' : `${fits.length} times work`} for your whole team, for example ${when(fits[0])}. Your team leader can book it now.`,
        link: `/evaluations/${event._id}`,
    });
    }
    const answered = teamsAnswered ? ` ${teamsAnswered} team(s) that asked for more slots can now book and were notified.` : '';
    return res.status(201).json({ message: `${usable.length} slots added.${answered}`, slotsCreated: usable.length, slotsSkipped: skipped, teamsAnswered });
} catch (error) {
    return sendError(res, error, 'Could not add slots');
}
};

// GET /api/evaluations  - staff: evaluations of courses they teach; students: of courses they take.
exports.listEvaluations = async (req, res) => {
try {
    let filter;
    if (isStaff(req.user)) {
    // Every evaluation of a course they teach (doctor and TAs alike), plus any they created.
    const entry = await Instructor.findOne({ email: req.user.email }).select('_id').lean();
    const taught = entry ? await CourseOffering.find({ instructors: entry._id }).distinct('_id') : [];
    filter = { $or: [{ courseOffering: { $in: taught } }, { createdBy: req.user._id }] };
    } else if (req.user.role === 'student') {
    const offeringIds = await StudentSchedule.find({ student: req.user._id, status: 'Processed' }).distinct('courses.courseOffering');
    filter = { courseOffering: { $in: offeringIds } };
    } else {
    return res.status(403).json({ message: 'Access denied for this role' });
    }
    const events = await EvaluationEvent.find({ ...filter, project: null })
    .populate({ path: 'courseOffering', select: 'course term', populate: [
      { path: 'course', select: 'courseCode name' }, { path: 'term', select: 'season academicYear' },
    ] })
    .sort({ registrationDeadline: -1 }).lean();

    // Students also see whether they already have a team and a booking.
    if (req.user.role === 'student') {
    const memberships = await EvaluationMember.find({ student: req.user._id, event: { $in: events.map((e) => e._id) } }).lean();
    const teams = await EvaluationTeam.find({ _id: { $in: memberships.map((m) => m.team) } }).populate('slot', 'start end room').lean();
    const teamByEvent = new Map(teams.map((t) => [String(t.event), t]));
    for (const event of events) {
        const team = teamByEvent.get(String(event._id));
        event.myTeam = team ? { _id: team._id, isLeader: same(team.leader, req.user._id), slot: team.slot } : null;
    }
    }
    return res.json({ count: events.length, events });
} catch (error) {
    return sendError(res, error, 'Could not load evaluations');
}
};

// GET /api/evaluations/:id
exports.getEvaluation = async (req, res) => {
try {
    const event = await loadEvent(req);
    const team = req.user.role === 'student' ? await myTeam(event, req.user._id) : null;
    return res.json({
    event,
    deadlinePassed: deadlinePassed(event),
    bookingOpen: !deadlinePassed(event) || offeredTo(team).length > 0,
    myTeam: team && { ...team.toObject(), isLeader: same(team.leader, req.user._id) },
    // The signed-in user as the team form needs them (the login response has no student ID).
    me: { _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId || null },
    });
} catch (error) {
    return sendError(res, error, 'Could not load the evaluation');
}
};

// POST /api/evaluations/:id/teams  (student = leader)  body: { studentIds: ["61-1005", "61-1006"] }
// Creates the leader's team, or replaces its members while it has no booking.
exports.saveTeam = async (req, res) => {
const created = [];
let newTeam = null;
try {
    const event = await loadEvent(req);
    if (req.user.role !== 'student') return res.status(403).json({ message: 'Only students register teams' });
    if (deadlinePassed(event)) return res.status(400).json({ message: 'Registration for this evaluation is closed' });

    const codes = [...new Set((req.body.studentIds || []).map((code) => String(code).trim()).filter(Boolean))];
    if (req.user.studentId && codes.includes(req.user.studentId)) {
    return res.status(400).json({ message: 'You are already in the team. Add only your teammates’ IDs.' });
    }
    const others = await Student.find({ studentId: { $in: codes } }).select('fullName studentId isActive').lean();
    const unknown = codes.filter((code) => !others.some((s) => s.studentId === code));
    if (unknown.length) return res.status(404).json({ message: `No student with ID ${unknown.join(', ')}` });

    const enrolled = await enrolledStudentIds(event.courseOffering);
    const members = [req.user._id, ...others.filter((s) => !same(s._id, req.user._id)).map((s) => s._id)];
    const notEnrolled = others.filter((s) => !s.isActive || !enrolled.includes(String(s._id)));
    if (notEnrolled.length) return res.status(400).json({ message: `${notEnrolled.map((s) => s.studentId).join(', ')} ${notEnrolled.length === 1 ? 'is' : 'are'} not enrolled in this course` });
    if (members.length < event.minTeamSize || members.length > event.maxTeamSize) {
    return res.status(400).json({ message: `A team needs ${event.minTeamSize} to ${event.maxTeamSize} members, including you. This team has ${members.length}.` });
    }

    let team = await myTeam(event, req.user._id);
    if (team && !same(team.leader, req.user._id)) return res.status(409).json({ message: 'You are already a member of another team. Only its leader can change it.' });
    if (team?.slot) return res.status(400).json({ message: 'Cancel your booking before changing the team' });
    if (!team) team = newTeam = await EvaluationTeam.create({ event: event._id, leader: req.user._id, members: [] });

    // Add the new members first; the unique index refuses anyone already in another team.
    const existing = (await EvaluationMember.find({ event: event._id, team: team._id }).lean()).map((m) => String(m.student));
    for (const student of members.filter((id) => !existing.includes(String(id)))) {
    try {
        created.push(await EvaluationMember.create({ event: event._id, team: team._id, student }));
    } catch (error) {
        if (error.code !== 11000) throw error;
        const taken = others.find((s) => same(s._id, student));
        throw evaluationError(409, `${taken ? `${taken.fullName} (${taken.studentId})` : 'You'} already ${taken ? 'is' : 'are'} in another team for this evaluation`);
    }
    }
    // Only after every new member was added, remove the members who were dropped.
    await EvaluationMember.deleteMany({ event: event._id, team: team._id, student: { $nin: members } });
    team.members = members;
    await team.save();

    await notifyMany(members.filter((id) => !same(id, req.user._id) && !existing.includes(String(id))), {
    type: 'evaluation-team',
    title: `${event.courseOffering.course.courseCode}: ${event.title}`,
    message: `${req.user.fullName} added you to their team. They will book the evaluation slot.`,
    link: `/evaluations/${event._id}`,
    });

    const saved = await myTeam(event, req.user._id);
    return res.status(201).json({ message: 'Team saved', team: { ...saved.toObject(), isLeader: true } });
} catch (error) {
    // Undo the rows this request added, so a refused team leaves nothing half-saved.
    if (created.length) await EvaluationMember.deleteMany({ _id: { $in: created.map((m) => m._id) } });
    if (newTeam) await EvaluationTeam.deleteOne({ _id: newTeam._id });
    return sendError(res, error, 'Could not save the team');
}
};

// GET /api/evaluations/:id/common-slots  (any member of a team)
exports.getCommonSlots = async (req, res) => {
try {
    const event = await loadEvent(req);
    const team = req.user.role === 'student' ? await myTeam(event, req.user._id) : null;
    if (!team) return res.status(400).json({ message: 'Register your team first' });
    // Slots closed by the staff are never shown. After the deadline a team sees only the slots the staff offered it.
    const offered = offeredTo(team);
    const slots = deadlinePassed(event) && !offered.length ? []
      : (await slotStatesForTeam(event, team, team.members)).filter((slot) => slot.status !== 'closed' && (!deadlinePassed(event) || offered.includes(String(slot._id))))
        .map((slot) => ({ ...slot, offered: offered.includes(String(slot._id)) }));
    const counts = slots.reduce((sum, slot) => ({ ...sum, [slot.status]: (sum[slot.status] || 0) + 1 }), {});
    return res.json({ team: { _id: team._id, members: team.members, isLeader: same(team.leader, req.user._id) }, counts, slots });
} catch (error) {
    return sendError(res, error, 'Could not load the slots');
}
};

// POST /api/evaluations/:id/booking  (leader)  body: { slotId }  - books, or moves an existing booking.
exports.bookOrMove = async (req, res) => {
try {
    const event = await loadEvent(req);
    const team = req.user.role === 'student' ? await myTeam(event, req.user._id) : null;
    if (!team) return res.status(400).json({ message: 'Register your team first' });
    if (!same(team.leader, req.user._id)) return res.status(403).json({ message: 'Only the team leader can book' });
    if (!canBookSlot(event, team, req.body.slotId)) return res.status(400).json({ message: 'The registration deadline has passed. You can only book one of the times the course staff offered.' });

    const raw = await EvaluationTeam.findById(team._id);
    const { slot, moved } = await bookSlot(event, raw, req.body.slotId);
    await notifyMany(raw.members, {
    type: 'evaluation-booked',
    title: `${event.courseOffering.course.courseCode}: ${event.title}`,
    message: `${moved ? 'Your evaluation moved to' : 'Your team is booked on'} ${when(slot)}.`,
    link: `/evaluations/${event._id}`,
    });
    return res.json({ message: moved ? 'Booking moved' : 'Slot booked', slot });
} catch (error) {
    return sendError(res, error, 'Could not book the slot');
}
};

// DELETE /api/evaluations/:id/booking  (leader, before the deadline)
exports.cancelMyBooking = async (req, res) => {
try {
    const event = await loadEvent(req);
    const team = req.user.role === 'student' ? await EvaluationTeam.findOne({ event: event._id, leader: req.user._id }) : null;
    if (!team) return res.status(403).json({ message: 'Only the team leader can cancel the booking' });
    if (deadlinePassed(event)) return res.status(400).json({ message: 'The registration deadline has passed. Ask the course staff.' });
    const slot = await cancelBooking(team);
    if (!slot) return res.status(400).json({ message: 'Your team has no booking' });
    await notifyMany(team.members, {
    type: 'evaluation-cancelled',
    title: `${event.courseOffering.course.courseCode}: ${event.title}`,
    message: `Your team’s booking on ${when(slot)} was cancelled by the leader.`,
    link: `/evaluations/${event._id}`,
    });
    return res.json({ message: 'Booking cancelled' });
} catch (error) {
    return sendError(res, error, 'Could not cancel the booking');
}
};

// GET /api/evaluations/:id/teams/:teamId/alternatives  (course staff)
// The slots the staff can offer a team when cancelling its booking: every member is free and nobody booked it.
exports.getTeamAlternatives = async (req, res) => {
try {
    const event = await loadEvent(req);
    if (!isStaff(req.user)) return res.status(403).json({ message: 'Only course staff can do this' });
    const team = await staffTeam(req, event);
    const slots = await freeSlotsForTeam(event, team);
    return res.json({ count: slots.length, slots: slots.map(({ _id, start, end, room }) => ({ _id, start, end, room })) });
} catch (error) {
    return sendError(res, error, 'Could not load the other slots');
}
};

// Close the cancelled slot and send the TA's proposed times to the whole team.
exports.staffCancelBooking = async (req, res) => {
try {
    if (req.user.role !== 'ta') throw evaluationError(403, 'Only TAs can cancel evaluation bookings.');
    const event = await loadEvent(req);
    if (event.registrationDeadline > new Date()) throw evaluationError(409, 'You can cancel only after the booking deadline.');
    const replacementTimes = typeof req.body?.replacementTimes === 'string' ? req.body.replacementTimes.trim() : '';
    if (!replacementTimes || replacementTimes.length > 1000) {
      throw evaluationError(400, 'Enter your available replacement times in up to 1,000 characters.');
    }
    const team = await staffTeam(req, event);
    if (!team.slot) return res.status(400).json({ message: 'This team has no booking' });

    await mongoose.connection.transaction(async session => {
      const reason = 'Cancelled by your TA';
      const slot = await EvaluationSlot.findOneAndUpdate({ _id: team.slot, event: event._id, team: team._id },
        { $set: { team: null, closedReason: reason } }, { session });
      if (!slot) throw evaluationError(409, 'This booking changed. Refresh and try again.');
      const updated = await EvaluationTeam.findOneAndUpdate({ _id: team._id, slot: slot._id }, { $set: {
        slot: null, staffCancellation: { reason, replacementTimes, start: slot.start, end: slot.end, room: slot.room, at: new Date() },
      } }, { session });
      if (!updated) throw evaluationError(409, 'This booking changed. Refresh and try again.');
      const evaluator = req.user.fullName || 'your TA';
      const contact = req.user.email ? ` at ${req.user.email}` : '';
      await notifyMany(updated.members, {
        type: 'evaluation-cancelled',
        title: `Evaluation booking cancelled: ${event.courseOffering.course.courseCode} · ${event.title}`,
        message: `Your team’s evaluation on ${cairo.format(slot.start)}–${cairo.format(slot.end)} Cairo time in ${slot.room} was cancelled.\n\nReplacement times from ${evaluator}:\n${replacementTimes}\n\nContact ${evaluator}${contact} and tell them which of these times work for you.`,
        link: `/evaluations/${event._id}`,
      }, { session });
    });
    return res.json({ message: 'Booking cancelled. The team was notified of your replacement times.' });
} catch (error) {
    return sendError(res, error, 'Could not cancel the booking');
}
};

// GET /api/evaluations/:id/dashboard  (course staff)
exports.getDashboard = async (req, res) => {
try {
    const event = await loadEvent(req);
    if (!isStaff(req.user)) return res.status(403).json({ message: 'Only course staff can see the dashboard' });
    const memberFields = 'fullName email studentId';
    const [slots, teams] = await Promise.all([
    EvaluationSlot.find({ event: event._id }).sort({ start: 1, room: 1 }).populate({ path: 'team', populate: { path: 'members leader', select: memberFields } }).lean(),
    EvaluationTeam.find({ event: event._id }).populate('members leader', memberFields).lean(),
    ]);
    const bookedTeams = teams.filter((t) => t.slot);
    return res.json({
    event,
    summary: {
        slots: slots.length,
        booked: slots.filter((s) => s.team).length,
        teams: teams.length,
        teamsWithoutBooking: teams.length - bookedTeams.length,
        studentsBooked: bookedTeams.reduce((sum, t) => sum + t.members.length, 0),
    },
    slots,
    teamsWithoutBooking: teams.filter((t) => !t.slot),
    });
} catch (error) {
    return sendError(res, error, 'Could not load the dashboard');
}
};

// POST /api/evaluations/:id/reminders  (course staff)
// Reminds every member of a team with an upcoming booking of its own date, time and room.
exports.sendReminders = async (req, res) => {
try {
    const event = await loadEvent(req);
    if (!isStaff(req.user)) return res.status(403).json({ message: 'Only course staff can send reminders' });
    const slots = await EvaluationSlot.find({ event: event._id, team: { $ne: null }, start: { $gt: new Date() } })
    .populate('team', 'members').lean();
    const booked = slots.filter((slot) => slot.team);
    if (!booked.length) return res.status(400).json({ message: 'No team has an upcoming booking to remind' });
    const title = `Reminder: ${event.courseOffering.course.courseCode} ${event.title}`;
    for (const slot of booked) {
    await notifyMany(slot.team.members, {
        type: 'evaluation-reminder',
        title,
        message: `Your team’s evaluation is on ${when(slot)} (${event.slotMinutes} minutes). Please be there on time with the whole team.`,
        link: `/evaluations/${event._id}`,
    });
    }
    const students = booked.reduce((sum, slot) => sum + slot.team.members.length, 0);
    return res.json({ message: `Reminder sent to ${students} ${students === 1 ? 'student' : 'students'} in ${booked.length} booked ${booked.length === 1 ? 'team' : 'teams'}` });
} catch (error) {
    return sendError(res, error, 'Could not send reminders');
}
};

// POST /api/evaluations/:id/slot-request  (any team member, before the deadline)
// The team has no time when every member is free: ask the course staff for more slots.
exports.requestMoreSlots = async (req, res) => {
try {
    const event = await loadEvent(req);
    const team = req.user.role === 'student' ? await myTeam(event, req.user._id) : null;
    if (!team) return res.status(400).json({ message: 'Register your team first' });
    if (team.slot) return res.status(400).json({ message: 'Your team already has a booking' });
    if (deadlinePassed(event)) return res.status(400).json({ message: 'The registration deadline has passed. Contact the course staff directly.' });
    const free = await freeSlotsForTeam(event, team);
    if (free.length > 0) return res.status(409).json({ message: `${free.length === 1 ? 'One time still works' : `${free.length} times still work`} for your whole team. Book one of them instead.` });
    if (team.slotRequest && Date.now() - new Date(team.slotRequest.at).getTime() < REQUEST_AGAIN_MS) {
    return res.status(409).json({ message: `Your team already asked on ${cairo.format(team.slotRequest.at)}. The course staff were notified.` });
    }
    const note = String(req.body.note || '').trim().slice(0, 300);

    team.slotRequest = { note, by: req.user._id, at: new Date() };
    await team.save();

    const names = team.members.map((m) => m.fullName).join(', ');
    const course = `${event.courseOffering.course.courseCode}: ${event.title}`;
    await notifyMany(await courseStaffIds(event), {
    type: 'evaluation-slot-request',
    title: course,
    message: `A team (${names}) has no time when every member is free and asks for more evaluation slots.${note ? ` Their note: "${note}"` : ''}`,
    link: `/evaluations/${event._id}`,
    });
    await notifyMany(team.members.filter((m) => !same(m._id, req.user._id)).map((m) => m._id), {
    type: 'evaluation-slot-request',
    title: course,
    message: `${req.user.fullName || 'A teammate'} asked the course staff for more slots, because no time works for the whole team. You will be notified when slots that fit are added.`,
    link: `/evaluations/${event._id}`,
    });
    return res.status(201).json({ message: 'Request sent to the course staff', slotRequest: team.slotRequest });
} catch (error) {
    return sendError(res, error, 'Could not send the request');
}
};

// GET /api/evaluations/:id/teams/:teamId/suggestions  (course staff)
// New times worth adding for this team: every member free and the room free, on the evaluation's days.
exports.getTeamSuggestions = async (req, res) => {
try {
    const event = await loadEvent(req);
    if (!isStaff(req.user)) return res.status(403).json({ message: 'Only course staff can see suggestions' });
    const team = await staffTeam(req, event);
    const suggestions = await suggestTimesForTeam(event, team);
    return res.json({ count: suggestions.length, suggestions });
} catch (error) {
    return sendError(res, error, 'Could not find new times for this team');
}
};
