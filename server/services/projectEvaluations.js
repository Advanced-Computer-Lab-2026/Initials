const { randomInt } = require('node:crypto');
const mongoose = require('mongoose');
const CourseProject = require('../models/CourseProject');
const CourseOffering = require('../models/CourseOffering');
const EvaluationEvent = require('../models/EvaluationEvent');
const EvaluationSlot = require('../models/EvaluationSlot');
const Instructor = require('../models/Instructor');
const Room = require('../models/Room');
const Student = require('../models/Student');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const { requireCondition: check, sameId, teamFor, editProject, enrolledStudents } = require('./courseProjects');
const { offeringTaughtBy, busyTimesFor, generateSlotTimes, removeRoomClashes } = require('./evaluationScheduling');
const { cairoParts, cairoToDate, cairoWeekday, cairoMinutes, overlaps } = require('../utils/cairoTime');
const { normalizeRoomCode } = require('../utils/roomAvailability');

const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const baseLink = project => '/evaluations/project/' + project._id;
const bookingLink = project => `/student/projects?course=${project.courseOffering}&project=${project._id}&view=evaluation`;
const label = (project, offering) => offering.course.name + ' · ' + project.title;
const staffRoles = ['dr', 'ta'];
const slotOrder = { free: 0, busy: 1, taken: 2, closed: 3 };

function bookingPriority(conflicts) {
  if (!conflicts.length) return 0;
  if (conflicts.every(({ type }) => type === 'lecture')) return 1;
  if (conflicts.every(({ type }) => ['lecture', 'tutorial', 'lab'].includes(type))) return 2;
  return Infinity;
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function queue(project, recipients, key, title, message, link = baseLink(project)) {
  for (const recipient of new Set(recipients.map(String))) {
    project.pendingNotifications.push({ recipient, title, message, link, dedupeKey: project._id + ':' + key });
  }
}

async function teachingAccounts(offering) {
  const entries = await Instructor.find({ _id: { $in: offering.instructors } }).select('email').lean();
  return User.find({ email: { $in: entries.map(entry => entry.email) }, role: { $in: staffRoles }, isActive: true })
    .select('fullName role').lean();
}

function reminderTime(start) {
  const { year, month, day, hour, minute } = cairoParts(start);
  const date = new Date(Date.UTC(year, month - 1, day - 5)).toISOString().slice(0, 10);
  const threshold = cairoToDate(date, String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0'));
  threshold.setUTCSeconds(start.getUTCSeconds(), start.getUTCMilliseconds());
  return threshold;
}

async function distribute(projectId, offering, staff) {
  await editProject(projectId, project => {
    if (!project.finalizedAt || project.evaluatorsAssignedAt) return;
    const tas = shuffled(staff.filter(person => person.role === 'ta'));
    if (!tas.length) {
      if (!project.noEvaluatorNoticeAt) {
        for (const team of project.teams) team.evaluationIssue = 'No eligible TA is assigned to the course.';
        queue(project, [project.createdBy], 'no-evaluators', 'No TAs available for project evaluations',
          label(project, offering) + ' has no eligible teaching assistants. Assign a TA to the course to continue.');
        project.noEvaluatorNoticeAt = new Date();
      }
      return;
    }
    shuffled(project.teams).forEach((team, index) => {
      team.evaluator = tas[index % tas.length]._id;
      team.evaluationIssue = undefined;
    });
    project.evaluatorsAssignedAt = new Date();
  });
}

async function remind(projectId, offering, now) {
  await editProject(projectId, project => {
    if (!project.evaluatorsAssignedAt || project.evaluatorReminderAt || reminderTime(project.evaluationStart) > now
      || project.evaluationStart <= now) return;
    const counts = new Map();
    for (const team of project.teams) counts.set(String(team.evaluator), (counts.get(String(team.evaluator)) || 0) + 1);
    for (const [ta, count] of counts) {
      queue(project, [ta], 'publish-reminder', 'Create project evaluation slots',
        `${label(project, offering)} runs from ${dateTime.format(project.evaluationStart)} to ${dateTime.format(project.evaluationEnd)}. Create and publish slots for your ${count} assigned teams.`,
        baseLink(project) + '?view=slots');
    }
    project.evaluatorReminderAt = now;
  });
}

async function access(projectId, user) {
  check(mongoose.isObjectIdOrHexString(projectId), 400, 'Choose a valid project.');
  const project = await CourseProject.findById(projectId).lean();
  check(project?.evaluationStart, 404, 'This project has no evaluation period.');
  if (staffRoles.includes(user.role)) return { project, offering: await offeringTaughtBy(user, project.courseOffering) };
  const offering = await CourseOffering.findById(project.courseOffering).populate('course', 'name courseCode');
  check(offering?.course, 404, 'Course offering not found.');
  check(user.role === 'student' && await StudentSchedule.exists({
    student: user._id, term: offering.term, status: 'Processed', 'courses.courseOffering': offering._id,
  }), 403, 'You must be enrolled in this course.');
  return { project, offering };
}

async function list(user) {
  const instructor = staffRoles.includes(user.role) && await Instructor.findOne({ email: user.email }).select('_id').lean();
  const offerings = user.role === 'student'
    ? await StudentSchedule.distinct('courses.courseOffering', { student: user._id, status: 'Processed' })
    : instructor ? await CourseOffering.distinct('_id', { instructors: instructor._id }) : [];
  return CourseProject.find({ courseOffering: { $in: offerings }, evaluationStart: { $type: 'date' } })
    .select('title evaluationStart evaluationEnd courseOffering')
    .populate({ path: 'courseOffering', select: 'course term', populate: [
      { path: 'course', select: 'name courseCode' }, { path: 'term', select: 'season academicYear' },
    ] })
    .sort('evaluationStart').lean();
}

function attendeeIds(team, values) {
  check(Array.isArray(values) && values.length && values.every(value =>
    typeof value === 'string' && team.members.some(member => sameId(member, value))), 400,
  'Select at least one attending member from your project team.');
  return [...new Set(values)];
}

async function scheduleConflicts(attendees, project, offering, session = null) {
  const { busy, term } = await busyTimesFor(attendees, { term: offering.term, project: project._id }, session);
  return (slot, members = attendees) => {
    const activeTeaching = !term?.teachingStart || (slot.start >= term.teachingStart && slot.start <= term.teachingEnd);
    const day = cairoWeekday(slot.start);
    const from = cairoMinutes(slot.start);
    const to = from + (slot.end - slot.start) / 60_000;
    return members.flatMap(student => {
      const schedule = busy.get(String(student));
      const types = new Set();
      if (activeTeaching) for (const entry of schedule.classes) {
        if (entry.day === day && overlaps(from, to, entry.from, entry.to)) types.add(entry.type || 'class');
      }
      if (schedule.evaluations.some(entry => overlaps(slot.start, slot.end, entry.start, entry.end))) types.add('evaluation');
      return [...types].map(type => ({ student, type }));
    });
  };
}

async function view(projectId, user, attendees, teamId) {
  const { project, offering } = await access(projectId, user);
  const student = user.role === 'student';
  const team = student && teamFor(project, user._id);
  const teams = student ? (team ? [team] : []) : user.role === 'ta'
    ? project.teams.filter(item => sameId(item.evaluator, user._id)) : project.teams;
  const conflictTeam = student ? team : teams.find(item => sameId(item._id, teamId));
  const filter = { project: project._id };
  if (student || user.role === 'ta') filter.createdBy = student ? team?.evaluator ?? null : user._id;
  const events = await EvaluationEvent.find(filter).select('createdBy minTeamSize maxTeamSize').lean();
  const slots = await EvaluationSlot.find({ event: { $in: events.map(event => event._id) } }).sort('start').lean();
  const selected = conflictTeam && attendees?.length ? attendeeIds(conflictTeam, attendees) : [];
  const conflictsFor = selected.length ? await scheduleConflicts(selected, project, offering) : () => [];
  const evaluatorEvent = events.find(event => sameId(event.createdBy, conflictTeam?.evaluator));
  const validAttendance = evaluatorEvent && selected.length >= evaluatorEvent.minTeamSize
    && selected.length <= evaluatorEvent.maxTeamSize;
  const names = await User.find({ _id: { $in: teams.flatMap(item => [
    ...item.members, item.evaluator, item.evaluationBooking?.bookedBy,
  ]).filter(Boolean) } }).select('fullName').lean();
  const students = await Student.find({ _id: { $in: teams.flatMap(item => item.members) } })
    .select(student ? 'fullName studentId' : 'fullName studentId email').lean();
  const roomCodes = user.role === 'ta' ? await Room.distinct('code') : [];
  const slotViews = slots.map(slot => {
    const conflicts = sameId(slot.event, evaluatorEvent?._id) ? conflictsFor(slot) : [];
    const yours = Boolean(conflictTeam && sameId(slot.projectTeam, conflictTeam._id));
    return {
      _id: slot._id, event: slot.event, start: slot.start, end: slot.end, room: slot.room, conflicts,
      status: slot.projectTeam && !yours ? 'taken' : slot.closedReason || slot.start <= new Date() ? 'closed' : conflicts.length ? 'busy' : 'free',
      yours,
      ...(!student && { team: slot.projectTeam }),
    };
  });
  const isOpenSlot = slot => !slot.yours && ['free', 'busy'].includes(slot.status);
  const bestPriority = Math.min(...slotViews.filter(isOpenSlot).map(slot => bookingPriority(slot.conflicts)));
  return {
    title: project.title, course: offering.course, projectId, evaluationStart: project.evaluationStart,
    evaluationEnd: project.evaluationEnd, finalized: Boolean(project.finalizedAt),
    distributed: Boolean(project.evaluatorsAssignedAt), bookingOpen: project.evaluationStart > new Date(),
    teams: teams.map(item => ({
      _id: item._id, members: item.members, evaluator: item.evaluator,
      booking: item.evaluationBooking, issue: item.evaluationIssue,
    })),
    rooms: roomCodes.sort(), names, students, events,
    slots: slotViews.map(slot => ({
      ...slot,
      bookable: Boolean(validAttendance) && isOpenSlot(slot) && Number.isFinite(bestPriority)
        && bookingPriority(slot.conflicts) === bestPriority,
    })).sort((a, b) => slotOrder[a.status] - slotOrder[b.status]
      || (a.status === 'busy' ? bookingPriority(a.conflicts) - bookingPriority(b.conflicts) : 0)
      || a.start - b.start),
  };
}

async function publish(projectId, user, input) {
  check(user.role === 'ta', 403, 'Only assigned TAs can publish evaluation slots.');
  const { offering } = await access(projectId, user);
  const { windows, slotMinutes, room } = input || {};
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  const evaluator = user._id;
  check(Number.isInteger(slotMinutes) && slotMinutes >= 5 && slotMinutes <= 240 && typeof room === 'string'
    && Array.isArray(windows) && windows.length && windows.length <= 30 && windows.every(window =>
      /^\d{4}-\d{2}-\d{2}$/.test(window?.date) && timePattern.test(window.startTime)
      && timePattern.test(window.endTime) && window.startTime < window.endTime), 400, 'Enter valid evaluation windows, a duration and a room.');
  const students = await enrolledStudents(offering._id);
  return mongoose.connection.transaction(async session => {
    // Serialize publication for the same room and TA, even across two projects.
    const inventory = await Room.find().select('code').session(session).lean();
    const location = inventory.find(item => item.code === room);
    check(location, 400, 'Choose a room from the university inventory.');
    const canonical = inventory.filter(item => normalizeRoomCode(item.code) === normalizeRoomCode(room))
      .sort((a, b) => String(a._id).localeCompare(String(b._id)))[0];
    await Room.collection.updateOne({ _id: canonical._id }, { $inc: { evaluationVersion: 1 } }, { session });
    await lockAccounts([evaluator], session);
    const project = await CourseProject.findById(projectId).session(session);
    check(project.evaluationStart > new Date(), 409, 'The booking deadline has passed. No more slots can be published.');
    const teams = project.teams.filter(team => sameId(team.evaluator, evaluator));
    check(project.evaluatorsAssignedAt && teams.length, 403, 'You have no assigned teams for this project.');
    const candidates = generateSlotTimes({ windows, slotMinutes, rooms: [location.code] }).sort((a, b) => a.start - b.start);
    check(candidates.length && candidates.length <= 500 && candidates.every((slot, index) =>
      slot.start >= project.evaluationStart && slot.end <= project.evaluationEnd && slot.start > new Date()
      && (!index || candidates[index - 1].end <= slot.start)), 400,
    'Use future, non-overlapping slots within the project evaluation period.');
    const sameTaEvents = await EvaluationEvent.distinct('_id', { createdBy: evaluator }).session(session);
    const sameTaSlots = await EvaluationSlot.find({ event: { $in: sameTaEvents }, start: { $lt: candidates.at(-1).end },
      end: { $gt: candidates[0].start } }).session(session).lean();
    check(!candidates.some(slot => sameTaSlots.some(other => overlaps(slot.start, slot.end, other.start, other.end))),
      409, 'One or more times overlap an existing evaluation on your timetable.');
    const { skipped } = await removeRoomClashes(candidates, offering.term, session, true);
    check(!skipped, 409, 'The selected room is already in use during one or more slots.');
    let event = await EvaluationEvent.findOne({ project: project._id, createdBy: evaluator }).session(session);
    const smallestTeam = Math.min(...teams.map(team => team.members.length));
    const largestTeam = Math.max(...teams.map(team => team.members.length));
    const minTeamSize = input.minAttendees ?? event?.minTeamSize ?? 1;
    const maxTeamSize = input.maxAttendees ?? event?.maxTeamSize ?? largestTeam;
    if (event) {
      check(minTeamSize === event.minTeamSize && maxTeamSize === event.maxTeamSize, 409,
        'Additional slots use the attendance limits already published for this evaluation.');
    } else {
      check(Number.isInteger(minTeamSize) && Number.isInteger(maxTeamSize)
        && minTeamSize >= 1 && minTeamSize <= smallestTeam && minTeamSize <= maxTeamSize
        && maxTeamSize <= largestTeam, 400, 'Choose attendance limits that fit your assigned teams.');
    }
    const existing = event ? await EvaluationSlot.countDocuments({ event: event._id, closedReason: null,
      $or: [{ projectTeam: { $ne: null } }, { start: { $gt: new Date() } }],
    }).session(session) : 0;
    check(existing + candidates.length >= teams.length, 400, `Publish at least ${teams.length} slots for your assigned teams.`);
    if (!event) {
      [event] = await EvaluationEvent.create([{
        project: project._id, courseOffering: offering._id, term: offering.term, createdBy: evaluator,
        title: project.title, slotMinutes, minTeamSize, maxTeamSize, rooms: [room],
        windows, registrationDeadline: project.evaluationStart,
      }], { session });
      const members = teams.flatMap(team => team.members);
      if (project.evaluationStart > new Date()) {
        if (!project.bookingAnnouncedAt) {
          const assigned = new Set(members.map(String));
          queue(project, students.map(student => student._id).filter(id => !assigned.has(String(id))),
            'booking-announced', 'Project evaluation booking is opening', label(project, offering) + ' evaluation slots are starting to be published. You can book when your TA publishes.', bookingLink(project));
          project.bookingAnnouncedAt = new Date();
        }
        queue(project, members, 'booking-open', 'Project evaluation booking is open',
          label(project, offering) + ' slots are published by your assigned TA. Book your team’s evaluation.', bookingLink(project));
      }
    }
    await EvaluationSlot.insertMany(candidates.map(slot => ({ ...slot, event: event._id })), { session });
    await project.save({ session });
    check(await CourseProject.exists({ _id: project._id, $expr: { $gt: ['$evaluationStart', '$$NOW'] } }).session(session),
      409, 'The booking deadline has passed. No more slots can be published.');
    return { published: candidates.length };
  }).catch(error => {
    if (error.code === 11000) check(false, 409, 'One of the slots was published at the same time. Refresh and check availability.');
    throw error;
  });
}

async function lockAccounts(ids, session) {
  for (const id of [...new Set(ids.map(String))].sort()) {
    await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $inc: { evaluationVersion: 1 } }, { session });
  }
}

async function notifyBooking(project, offering, team, slot, booking, action, session, replacementTimes = '') {
  const people = await User.find({ _id: { $in: [team.evaluator, booking.bookedBy, ...booking.attendees].filter(Boolean) } })
    .select('fullName email').session(session).lean();
  const byId = new Map(people.map(person => [String(person._id), person]));
  const name = id => byId.get(String(id))?.fullName || 'Team member';
  const details = `${label(project, offering)}. ${dateTime.format(slot.start)} to ${dateTime.format(slot.end)} Cairo time, room ${slot.room}. Evaluator ${name(team.evaluator)}. Attending ${booking.attendees.map(name).join(', ')}.`;
  const conflicts = booking.conflicts.map(item => name(item.student) + ' (' + item.type + ')').join(', ');
  const text = booking.automatic ? 'The system assigned your team an evaluation after booking closed.'
    : `${name(booking.bookedBy)} ${action} your team’s evaluation.`;
  const key = `${action}:${new mongoose.Types.ObjectId()}`;
  const evaluatorEmail = byId.get(String(team.evaluator))?.email;
  const followUp = action === 'cancelled'
    ? `\n\nReplacement times from your evaluator:\n${replacementTimes}\n\nContact your evaluator, ${name(team.evaluator)}${evaluatorEmail ? ' at ' + evaluatorEmail : ''}, and tell them which of these times work for you.`
    : '';
  queue(project, team.members, key, 'Project evaluation ' + action,
    text + ' ' + details + (conflicts ? ' Schedule conflicts: ' + conflicts + '.' : '') + followUp, bookingLink(project));
  if (conflicts && action === 'assigned') queue(project, [team.evaluator], key + ':conflicts',
    'Automatic evaluation has schedule conflicts', details + ' Schedule conflicts: ' + conflicts);
}

async function setBooking(projectId, user, action, input = {}) {
  check(user.role === 'student' || user.role === 'ta', 403, 'Instructors can only view team assignments.');
  check(user.role !== 'ta' || action === 'cancel', 403, 'Teaching assistants can cancel bookings only.');
  const { offering } = await access(projectId, user);
  const student = user.role === 'student';
  return mongoose.connection.transaction(async session => {
    const project = await CourseProject.findById(projectId).session(session);
    const team = student ? teamFor(project, user._id) : project.teams.id(input?.teamId);
    check(team?.evaluator && (student || sameId(team.evaluator, user._id)), 403,
      'You can only manage a project team assigned to you.');
    check(user.role !== 'ta' || project.evaluationStart <= new Date(), 409,
      'Teaching assistants can cancel bookings after the booking deadline.');
    check(!student || project.evaluationStart > new Date(), 409, 'Student evaluation booking has closed.');
    const previous = team.evaluationBooking;
    check(!student || action !== 'cancel', 403, 'Students cannot cancel evaluation bookings.');
    if (student && action === 'move' && previous) {
      check(sameId(previous.bookedBy, user._id), 403, 'Only the student who booked this evaluation can move it.');
    }
    check(action === 'book' ? !previous : previous, 409,
      action === 'book' ? 'Your team already has a confirmed evaluation.' : 'Your team has no confirmed evaluation.');
    let nextSlot;
    let booking;
    let replacementTimes;
    if (action === 'cancel') {
      replacementTimes = typeof input?.replacementTimes === 'string' ? input.replacementTimes.trim() : '';
      check(replacementTimes.length > 0 && replacementTimes.length <= 1000, 400,
        'Enter your available replacement times in up to 1,000 characters.');
      nextSlot = await EvaluationSlot.findById(previous.slot).session(session);
      check(nextSlot, 409, 'The booked slot could not be found.');
      booking = { attendees: previous.attendees, bookedBy: user._id, conflicts: previous.conflicts ?? [] };
      team.evaluationBooking = undefined;
      team.evaluationIssue = 'Booking cancelled. Check your notification for replacement times and tell your evaluator which ones work for you.';
    } else {
      const attendees = attendeeIds(team, input?.attendees ?? (action === 'move' ? previous.attendees.map(String) : undefined));
      await lockAccounts([...attendees, team.evaluator], session);
      check(mongoose.isObjectIdOrHexString(input.slotId), 400, 'Choose an evaluation slot.');
      const event = await EvaluationEvent.findOne({ project: project._id, createdBy: team.evaluator }).session(session);
      check(event, 409, 'Your assigned TA has not published evaluation slots yet.');
      const maximum = Math.min(event.maxTeamSize, team.members.length);
      check(attendees.length >= event.minTeamSize && attendees.length <= maximum, 400,
        `Select between ${event.minTeamSize} and ${maximum} attending team members.`);
      nextSlot = await EvaluationSlot.findOne({ _id: input.slotId, event: event._id, closedReason: null }).session(session);
      check(nextSlot && nextSlot.start > new Date() && (!nextSlot.projectTeam || sameId(nextSlot.projectTeam, team._id)), 409,
        'This slot is no longer available. Refresh and choose another slot.');
      check(!student || action !== 'move' || !sameId(nextSlot._id, previous.slot), 400,
        'Choose a different slot to reschedule this evaluation.');
      const conflictsFor = await scheduleConflicts(attendees, project, offering, session);
      const conflicts = conflictsFor(nextSlot);
      if (conflicts.length) {
        const priority = bookingPriority(conflicts);
        check(student && Number.isFinite(priority), 409, 'Selected attendees have a blocking schedule conflict in this slot.');
        const alternatives = await EvaluationSlot.find({
          event: event._id, _id: { $ne: nextSlot._id }, projectTeam: null, closedReason: null,
          start: { $gt: new Date() },
        }).session(session).lean();
        check(!alternatives.some(slot => bookingPriority(conflictsFor(slot)) < priority), 409,
          'A higher-priority time is available. Choose a conflict-free time or a time with only lecture conflicts first.');
      }
      check(!student || project.evaluationStart > new Date(), 409, 'Student evaluation booking has closed.');
      booking = {
        slot: nextSlot._id, attendees,
        bookedBy: previous ? previous.bookedBy : user._id,
        conflicts, automatic: previous?.automatic ?? false,
      };
      team.evaluationBooking = booking;
      team.evaluationIssue = undefined;
    }
    if (previous && (action === 'cancel' || !sameId(previous.slot, nextSlot._id))) {
      await EvaluationSlot.updateOne({ _id: previous.slot, projectTeam: team._id }, { $set: { projectTeam: null } }, { session });
    }
    if (action !== 'cancel') {
      nextSlot.projectTeam = team._id;
      await nextSlot.save({ session });
    }
    await notifyBooking(project, offering, team, nextSlot, { ...booking, bookedBy: user._id, automatic: false },
      { book: 'booked', move: 'rescheduled', cancel: 'cancelled' }[action], session, replacementTimes);
    check(!student || project.evaluationStart > new Date(), 409, 'Student evaluation booking has closed.');
    if (student) project.$where = { $expr: { $gt: ['$evaluationStart', '$$NOW'] } };
    await project.save({ session });
    return { booking: action === 'cancel' ? null : booking };
  }).catch(error => {
    if (error.code === 11000) check(false, 409, 'Your team’s booking changed. Refresh and try again.');
    if (student && ['VersionError', 'DocumentNotFoundError'].includes(error.name)) {
      check(false, 409, 'The project or booking deadline changed. Refresh and try again.');
    }
    throw error;
  });
}

// Augment existing matches until each team has a conflict-free slot or no such assignment is possible.
function matchFreeSlots(teams, slots, conflictsFor) {
  const compatible = new Map(teams.map(team => [
    team, shuffled(slots.filter(slot => !conflictsFor(team, slot).length)),
  ]));
  const owners = new Map();
  function assign(team, visited) {
    for (const slot of compatible.get(team)) {
      if (visited.has(slot)) continue;
      visited.add(slot);
      if (!owners.has(slot) || assign(owners.get(slot), visited)) {
        owners.set(slot, team);
        return true;
      }
    }
    return false;
  }
  for (const team of shuffled(teams)) assign(team, new Set());
  return owners;
}

async function assignUnbooked(projectId, offering, now) {
  await mongoose.connection.transaction(async session => {
    const project = await CourseProject.findById(projectId).session(session);
    if (!project.evaluatorsAssignedAt || project.evaluationsAssignedAt || project.evaluationStart > now) return;
    const unbooked = project.teams.filter(team => !team.evaluationBooking);
    const attendees = unbooked.flatMap(team => team.members).map(String);
    await lockAccounts(attendees, session);
    const conflictsFor = await scheduleConflicts(attendees, project, offering, session);
    for (const evaluator of new Set(unbooked.map(team => String(team.evaluator)))) {
      const teams = unbooked.filter(team => sameId(team.evaluator, evaluator));
      const event = await EvaluationEvent.findOne({ project: project._id, createdBy: evaluator }).session(session);
      const slots = event ? await EvaluationSlot.find({ event: event._id, projectTeam: null, closedReason: null,
        start: { $gt: new Date() },
      }).session(session) : [];
      const attending = team => team.members.slice(0, event?.maxTeamSize ?? team.members.length);
      const conflicts = (team, slot) => conflictsFor(slot, attending(team).map(String));
      const matching = matchFreeSlots(teams, slots, conflicts);
      const fallback = shuffled(slots.filter(slot => !matching.has(slot)));
      const assigned = new Map([...matching].map(([slot, team]) => [team, slot]));
      for (const team of shuffled(teams)) {
        let slot = assigned.get(team);
        if (!slot || slot.start <= new Date()) {
          while (fallback.length && (!slot || slot.start <= new Date())) slot = fallback.pop();
        }
        if (!slot || slot.start <= new Date()) {
          team.evaluationIssue = event ? 'No remaining evaluation slots for this TA.' : 'The assigned TA has not published evaluation slots.';
          const members = await User.find({ _id: { $in: team.members } }).select('fullName').session(session).lean();
          queue(project, [evaluator, project.createdBy], 'unassigned:' + team._id, 'Team requires an evaluation booking',
            `${label(project, offering)}. ${members.map(member => member.fullName).join(', ')}. ${team.evaluationIssue}`);
          continue;
        }
        const booking = { slot: slot._id, attendees: attending(team), automatic: true, conflicts: conflicts(team, slot) };
        team.evaluationBooking = booking;
        team.evaluationIssue = undefined;
        slot.projectTeam = team._id;
        await slot.save({ session });
        await notifyBooking(project, offering, team, slot, booking, 'assigned', session);
      }
    }
    project.evaluationsAssignedAt = now;
    await project.save({ session });
  });
}

async function processDueProjects(now = new Date()) {
  for await (const project of CourseProject.find({
    finalizedAt: { $ne: null }, evaluationStart: { $type: 'date' }, evaluationsAssignedAt: null,
  }).select('courseOffering evaluatorsAssignedAt').lean().cursor()) {
    try {
      const offering = await CourseOffering.findById(project.courseOffering).populate('course', 'name');
      if (!offering?.course) continue;
      if (!project.evaluatorsAssignedAt) await distribute(project._id, offering, await teachingAccounts(offering));
      await remind(project._id, offering, now);
      await assignUnbooked(project._id, offering, now);
    } catch (error) {
      console.error('Project evaluation processing failed', project._id, error.message);
    }
  }
}

async function remindTeams(projectId, user) {
  const { offering } = await access(projectId, user);
  check(user.role === 'ta', 403, 'Only the assigned TA can send booking reminders.');
  return editProject(projectId, async project => {
    check(project.evaluationStart > new Date() && await EvaluationEvent.exists({ project: project._id, createdBy: user._id }),
      409, 'Publish slots while booking is open before sending reminders.');
    const teams = project.teams.filter(team => sameId(team.evaluator, user._id) && !team.evaluationBooking);
    queue(project, teams.flatMap(team => team.members), 'ta-reminder:' + new Date().toISOString().slice(0, 10),
      'Book your project evaluation', label(project, offering) + ' booking closes ' + dateTime.format(project.evaluationStart) + ' Cairo time.',
      bookingLink(project));
    return { reminded: teams.length };
  });
}

async function scheduledEvaluations(studentId, offeringIds) {
  const projects = await CourseProject.find({ courseOffering: { $in: offeringIds },
    'teams.evaluationBooking.attendees': studentId,
  }).select('courseOffering title teams').populate({
    path: 'courseOffering', select: 'course', populate: { path: 'course', select: 'name courseCode' },
  }).lean();
  const entries = projects.flatMap(project => project.teams
    .filter(team => team.evaluationBooking?.attendees.some(member => sameId(member, studentId)))
    .map(team => ({ project, team })));
  if (!entries.length) return [];
  const slots = await EvaluationSlot.find({ _id: { $in: entries.map(({ team }) => team.evaluationBooking.slot) } }).lean();
  const byId = new Map(slots.map(slot => [String(slot._id), slot]));
  return entries.flatMap(({ project, team }) => {
    const slot = byId.get(String(team.evaluationBooking.slot));
    return slot ? [{ id: slot._id, title: project.title, course: project.courseOffering.course,
      start: slot.start, end: slot.end, room: slot.room, link: baseLink(project) }] : [];
  }).sort((a, b) => a.start - b.start);
}

module.exports = { list, view, publish, setBooking, processDueProjects, remindTeams, matchFreeSlots, reminderTime, scheduledEvaluations };
