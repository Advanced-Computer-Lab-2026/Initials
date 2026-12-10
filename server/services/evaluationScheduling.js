// Feature 5: team evaluation scheduling. The rules live here; the controller only handles requests.
const mongoose = require('mongoose');
const CourseOffering = require('../models/CourseOffering');
const Instructor = require('../models/Instructor');
const StudentSchedule = require('../models/StudentSchedule');
const Term = require('../models/Term');
const { Slot } = require('../models/Slot');
const EvaluationSlot = require('../models/EvaluationSlot');
const EvaluationTeam = require('../models/EvaluationTeam');
const EvaluationMember = require('../models/EvaluationMember');
const CourseProject = require('../models/CourseProject');
const { cairoToDate, cairoWeekday, cairoMinutes, toMinutes, overlaps } = require('../utils/cairoTime');
const { normalizeRoomCode } = require('../utils/roomAvailability');

// An error with an HTTP status, so the controller can answer with the right code.
function evaluationError(status, message) {
const error = new Error(message);
error.status = status;
return error;
}

const isId = (value) => mongoose.Types.ObjectId.isValid(value);
const same = (a, b) => String(a) === String(b);

// ---------- Who may do what ----------

// The offering, if the signed-in dr/ta teaches it. Otherwise a 403.
async function offeringTaughtBy(user, offeringId) {
if (!isId(offeringId)) throw evaluationError(400, 'Choose a valid course offering');
const offering = await CourseOffering.findById(offeringId).populate('course', 'courseCode name');
if (!offering) throw evaluationError(404, 'Course offering not found');
const entry = await Instructor.findOne({ email: user.email }).select('_id').lean();
if (!entry || !offering.instructors.some((id) => same(id, entry._id))) {
    throw evaluationError(403, 'You can only manage evaluations for courses you teach');
}
return offering;
}

// Students with a processed schedule that contains this offering.
async function enrolledStudentIds(offering) {
const ids = await StudentSchedule.find({
    term: offering.term, status: 'Processed', 'courses.courseOffering': offering._id,
}).distinct('student');
return ids.map(String);
}

// ---------- Generating slots ----------

// Pure: every full slot inside every window, for every room. A last piece shorter than
// slotMinutes is skipped. Returns [{ start, end, room }].
function generateSlotTimes({ windows, slotMinutes, rooms }) {
const slots = [];
for (const window of windows) {
    const first = toMinutes(window.startTime);
    const last = toMinutes(window.endTime);
    for (let minute = first; minute + slotMinutes <= last; minute += slotMinutes) {
    const start = cairoToDate(window.date, `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`);
      const end = new Date(start.getTime() + slotMinutes * 60000);
    for (const room of rooms) slots.push({ start, end, room });
    }
}
return slots;
}

// Drops the slots whose room is already in use: by a class in the timetable of that term,
// or by a slot of another evaluation. Returns { usable, skipped }.
async function removeRoomClashes(candidates, termId, session = null, publishedOnly = false) {
if (!candidates.length) return { usable: [], skipped: 0 };
const term = await Term.findById(termId).session(session).lean();
const offerings = await CourseOffering.find({ term: termId, ...(publishedOnly && { isPublished: true }) }).select('slots').session(session).lean();
const classes = await Slot.find({ _id: { $in: offerings.flatMap((o) => o.slots) } })
    .select('day startTime endTime room').session(session).lean();
const times = candidates.map((slot) => slot.start.getTime());
const evaluations = await EvaluationSlot.find({
    start: { $lt: new Date(Math.max(...times) + 24 * 3600000) },
    end: { $gt: new Date(Math.min(...times) - 24 * 3600000) },
}).select('start end room').session(session).lean();

const usable = [];
let skipped = 0;
for (const slot of candidates) {
    const teaching = !term?.teachingStart || (slot.start >= term.teachingStart && slot.start <= term.teachingEnd);
    const day = cairoWeekday(slot.start);
    const from = cairoMinutes(slot.start);
    const to = from + (slot.end - slot.start) / 60000;
    const room = normalizeRoomCode(slot.room);
    const classClash = teaching && classes.some((c) => normalizeRoomCode(c.room) === room && c.day === day
    && overlaps(from, to, toMinutes(c.startTime), toMinutes(c.endTime)));
    const evaluationClash = evaluations.some((e) => normalizeRoomCode(e.room) === room && overlaps(slot.start, slot.end, e.start, e.end));
    if (classClash || evaluationClash) skipped += 1; else usable.push(slot);
}
return { usable, skipped };
}

// ---------- Finding common free time ----------

// For each student: the weekly classes of their processed schedule in this term,
// and the evaluations they booked in other events. Returns Map(studentId -> busy).
async function busyTimesFor(studentIds, event, session = null) {
const busy = new Map(studentIds.map((id) => [String(id), { classes: [], evaluations: [] }]));
const term = await Term.findById(event.term).session(session).lean();

const schedules = await StudentSchedule.find({ student: { $in: studentIds }, term: event.term, status: 'Processed' })
    .select('student courses').session(session).lean();
const slotIds = schedules.flatMap((s) => s.courses.flatMap((c) => [...c.lectureSlots, ...c.tutorialSlots, ...c.labSlots]));
const slots = new Map((await Slot.find({ _id: { $in: slotIds } }).select('day startTime endTime type').session(session).lean()).map((s) => [String(s._id), s]));
for (const schedule of schedules) {
    const entry = busy.get(String(schedule.student));
    for (const course of schedule.courses) {
    for (const id of [...course.lectureSlots, ...course.tutorialSlots, ...course.labSlots]) {
        const slot = slots.get(String(id));
        if (slot) entry.classes.push({ day: slot.day, from: toMinutes(slot.startTime), to: toMinutes(slot.endTime), type: slot.type });
    }
    }
}

  // Evaluations of other events that these students already booked.
const memberships = await EvaluationMember.find({ student: { $in: studentIds }, ...(event._id && { event: { $ne: event._id } }) }).select('student team').session(session).lean();
const teams = await EvaluationTeam.find({ _id: { $in: memberships.map((m) => m.team) }, slot: { $ne: null } }).select('slot').session(session).lean();
const booked = new Map((await EvaluationSlot.find({ _id: { $in: teams.map((t) => t.slot) } }).select('start end').session(session).lean()).map((s) => [String(s._id), s]));
const teamSlot = new Map(teams.map((t) => [String(t._id), booked.get(String(t.slot))]));
for (const membership of memberships) {
    const slot = teamSlot.get(String(membership.team));
    if (slot) busy.get(String(membership.student)).evaluations.push({ start: slot.start, end: slot.end });
}

const projects = await CourseProject.find({
    ...(event.project && { _id: { $ne: event.project } }),
    'teams.evaluationBooking.attendees': { $in: studentIds },
}).select('teams.evaluationBooking').session(session).lean();
const bookings = projects.flatMap(project => project.teams.map(team => team.evaluationBooking).filter(Boolean));
const projectSlots = await EvaluationSlot.find({ _id: { $in: bookings.map(booking => booking.slot) } })
    .select('start end').session(session).lean();
const projectSlotById = new Map(projectSlots.map(slot => [String(slot._id), slot]));
for (const booking of bookings) {
    const slot = projectSlotById.get(String(booking.slot));
    if (slot) for (const attendee of booking.attendees) busy.get(String(attendee))?.evaluations.push(slot);
}

return { busy, term };
}

// Is this student busy during this slot? Classes count only during the term's teaching weeks.
function isBusy(entry, slot, term) {
const teaching = !term?.teachingStart || (slot.start >= term.teachingStart && slot.start <= term.teachingEnd);
if (teaching) {
    const day = cairoWeekday(slot.start);
    const from = cairoMinutes(slot.start);
    const to = from + (new Date(slot.end) - new Date(slot.start)) / 60000;
    if (entry.classes.some((c) => c.day === day && overlaps(from, to, c.from, c.to))) return true;
}
return entry.evaluations.some((e) => overlaps(slot.start, slot.end, e.start, e.end));
}

// Every slot of the event with its state for this team:
//   'yours'  the team's own booking
//   'free'   free for every member
//   'busy'   at least one member has a class or another evaluation (busyMembers says who, not why)
//   'taken'  booked by another team, or already in the past
//   'closed' closed by the course staff when they cancelled a booking here (`reason` says why)
async function slotStatesForTeam(event, team, members) {
const slots = await EvaluationSlot.find({ event: event._id }).sort({ start: 1, room: 1 }).lean();
const { busy, term } = await busyTimesFor(members.map((m) => m._id), event);
const now = new Date();
return slots.map((slot) => {
    const base = { _id: slot._id, start: slot.start, end: slot.end, room: slot.room };
    if (team && same(slot.team, team._id)) return { ...base, status: 'yours', busyMembers: [] };
    if (slot.closedReason) return { ...base, status: 'closed', busyMembers: [], reason: slot.closedReason };
    if (slot.team || slot.start <= now) return { ...base, status: 'taken', busyMembers: [] };
    const busyMembers = members.filter((m) => isBusy(busy.get(String(m._id)), slot, term)).map((m) => m.fullName);
    return { ...base, status: busyMembers.length ? 'busy' : 'free', busyMembers };
});
}

// ---------- Suggesting new times ----------

const SUGGEST_FROM = '08:00'; // university day used when looking for new times
const SUGGEST_TO = '18:00';
const SUGGEST_BLOCK_MINUTES = 120; // long free stretches are offered as blocks of up to two hours
const cairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const hhmm = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// New times the staff could add for a team that has no common free slot: on the evaluation's
// days (still to come), between 08:00 and 18:00, in the evaluation's rooms, where every member is
// free and the room has no class or other evaluation. Back-to-back times are merged into ranges of up to two hours:
// [{ date: 'YYYY-MM-DD', startTime, endTime, room, slots }], earliest first.
async function suggestTimesForTeam(event, team) {
const now = new Date();
const today = cairoDate.format(now);
const days = [...new Set(event.windows.map((w) => w.date))].filter((date) => date >= today).sort();
if (days.length === 0) return [];

const candidates = generateSlotTimes({
    windows: days.map((date) => ({ date, startTime: SUGGEST_FROM, endTime: SUGGEST_TO })),
    slotMinutes: event.slotMinutes,
    rooms: event.rooms,
}).filter((slot) => slot.start > now);
const { busy, term } = await busyTimesFor(team.members, event);
const everyoneFree = candidates.filter((slot) => team.members.every((id) => !isBusy(busy.get(String(id)), slot, term)));
if (everyoneFree.length === 0) return [];
const { usable } = await removeRoomClashes(everyoneFree, event.term);

const ranges = [];
for (const slot of usable.sort((a, b) => a.room.localeCompare(b.room) || a.start - b.start)) {
    const date = cairoDate.format(slot.start);
    const from = cairoMinutes(slot.start);
    const last = ranges[ranges.length - 1];
    const fitsBlock = last && last.to + event.slotMinutes - last.from <= Math.max(SUGGEST_BLOCK_MINUTES, event.slotMinutes);
    if (last && last.room === slot.room && last.date === date && last.to === from && fitsBlock) {
    last.to = from + event.slotMinutes;
    last.slots += 1;
    } else {
    ranges.push({ date, room: slot.room, from, to: from + event.slotMinutes, slots: 1 });
    }
}
return ranges
    .sort((a, b) => a.date.localeCompare(b.date) || a.from - b.from || a.room.localeCompare(b.room))
    .map(({ date, room, from, to, slots }) => ({ date, startTime: hhmm(from), endTime: hhmm(to), room, slots }));
}

// ---------- Booking ----------

// Books `slotId` for the team, or moves the team's booking there. Safe when two leaders click at once:
// 1. claim the new slot only if it is still free (one conditional update),
// 2. point the team at it only if the team still has the booking we read,
// 3. free the old slot. If step 2 fails, the claim from step 1 is undone.
async function bookSlot(event, team, slotId) {
if (!isId(slotId)) throw evaluationError(400, 'Choose a valid slot');
const members = await mongoose.model('User').find({ _id: { $in: team.members } }).select('fullName').lean();
const states = await slotStatesForTeam(event, team, members);
const wanted = states.find((s) => same(s._id, slotId));
if (!wanted) throw evaluationError(404, 'Slot not found in this evaluation');
if (wanted.status === 'yours') throw evaluationError(400, 'Your team is already booked in this slot');
if (wanted.status === 'closed') throw evaluationError(409, `The course staff closed this slot: ${wanted.reason}. Choose another one.`);
if (wanted.status === 'taken') throw evaluationError(409, 'This slot is no longer available. Choose another one.');
if (wanted.status === 'busy') throw evaluationError(409, `Not everyone is free at this time: ${wanted.busyMembers.join(', ')}`);

const claimed = await EvaluationSlot.findOneAndUpdate({ _id: slotId, event: event._id, team: null, closedReason: null }, { team: team._id }, { returnDocument: 'after' });
if (!claimed) throw evaluationError(409, 'This slot was just taken by another team. Choose another one.');

const oldSlot = team.slot;
const updated = await EvaluationTeam.findOneAndUpdate({ _id: team._id, slot: oldSlot }, { slot: claimed._id, staffCancellation: null, slotRequest: null }, { returnDocument: 'after' });
if (!updated) {
    await EvaluationSlot.updateOne({ _id: claimed._id, team: team._id }, { team: null });
    throw evaluationError(409, 'Your team’s booking changed at the same time. Refresh and try again.');
}
if (oldSlot) await EvaluationSlot.updateOne({ _id: oldSlot, team: team._id }, { team: null });
return { team: updated, slot: claimed, moved: Boolean(oldSlot) };
}

// Frees the team's slot. Returns the slot that was freed, or null if there was none.
async function cancelBooking(team) {
if (!team.slot) return null;
const updated = await EvaluationTeam.findOneAndUpdate({ _id: team._id, slot: team.slot }, { slot: null });
if (!updated) throw evaluationError(409, 'The booking changed at the same time. Refresh and try again.');
return EvaluationSlot.findOneAndUpdate({ _id: team.slot, team: team._id }, { team: null }, { returnDocument: 'before' });
}

module.exports = {
evaluationError, isId, same,
offeringTaughtBy, enrolledStudentIds,
generateSlotTimes, removeRoomClashes, busyTimesFor,
slotStatesForTeam, bookSlot, cancelBooking, suggestTimesForTeam,
};
