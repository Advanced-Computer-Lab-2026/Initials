// Req. 116: turns a student's processed schedule into weekly Google Calendar events.
//
// Every lecture, tutorial and lab session becomes ONE recurring event that repeats
// every week from the teaching start to the teaching end of the current term, in
// the university timezone (Africa/Cairo).

const { pickCurrentTerm } = require('../utils/termRules');

const TIMEZONE = 'Africa/Cairo';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 24 * 60 * 60 * 1000;

// "2026-09-20": the calendar day of an instant in the university timezone.
const cairoDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(new Date(date));

const toUtcMidnight = (day) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date));
};

// The first date, on or after the teaching start, that falls on the given weekday.
function firstOccurrence(teachingStart, weekday) {
  const start = toUtcMidnight(cairoDay(teachingStart));
  const wanted = WEEKDAYS.indexOf(weekday);
  const shift = (wanted - start.getUTCDay() + 7) % 7;
  return new Date(start.getTime() + shift * DAY_MS).toISOString().slice(0, 10);
}

// Google needs the end of a repeating timed event as a UTC instant. The end of the last
// teaching day is far enough from the next weekly session that "23:59:59Z" is safe.
const untilStamp = (teachingEnd) => `${cairoDay(teachingEnd).replaceAll('-', '')}T235959Z`;

const typeLabel = (type) => String(type).charAt(0).toUpperCase() + String(type).slice(1).toLowerCase();

// sessions: [{ courseCode, courseName, type, groupNumber, day, startTime, endTime, room, instructor }]
// term: { teachingStart, teachingEnd }
function buildEvents(sessions, term) {
  const lastDay = cairoDay(term.teachingEnd);
  const events = [];

  for (const session of sessions) {
    const date = firstOccurrence(term.teachingStart, session.day);
    if (date > lastDay) continue; // the weekday never occurs while teaching is running

    const slotType = typeLabel(session.type);
    const instructor = session.instructor?.trim() || '';
    const groupLabel = String(session.type).toLowerCase() === 'lecture' ? 'Group' : 'Tutorial';
    events.push({
      summary: `${session.courseCode} ${session.courseName} (${slotType})${instructor ? ` — ${instructor}` : ''}`,
      location: session.room,
      description: [
        `Slot type: ${slotType}`,
        `${groupLabel} ${session.groupNumber}`,
        `Instructor: ${instructor || 'Not assigned'}`,
      ].join('\n'),
      start: { dateTime: `${date}T${session.startTime}:00`, timeZone: TIMEZONE },
      end: { dateTime: `${date}T${session.endTime}:00`, timeZone: TIMEZONE },
      recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${untilStamp(term.teachingEnd)}`],
    });
  }
  return events;
}

// Finds what can be synced for a student, or says why nothing can.
// Returns { term, sessions } or { error: 'no-term' | 'no-student' | 'not-processed' | 'no-schedule' }.
async function loadSyncableSchedule(studentId, { now = new Date(), overrides = {} } = {}) {
  const d = { ...overrides };
  d.Term ||= require('../models/Term');
  d.Student ||= require('../models/Student');
  d.StudentSchedule ||= require('../models/StudentSchedule');
  d.getLatestActions ||= require('./studentWorkflow').getLatestActions;
  d.getWorkflowState ||= require('./workflowStatus').getWorkflowState;
  if (!overrides.StudentSchedule) {
    // Registered so populate() can resolve them.
    require('../models/Course');
    require('../models/CourseOffering');
    require('../models/Slot');
    require('../models/Instructor');
  }

  const term = pickCurrentTerm(await d.Term.find().lean(), now);
  if (!term) return { error: 'no-term' };

  const student = await d.Student.findById(studentId).select('studentType').lean();
  if (!student) return { error: 'no-student' };

  // An advising student's schedule is only theirs to export once it has been processed.
  const isAdvising = student.studentType === 'Advising';
  const instructorOf = { path: 'instructor', select: 'fullName' };
  const schedule = await d.StudentSchedule.findOne({
    student: student._id,
    term: term._id,
    ...(isAdvising ? {} : { status: 'Processed' }),
  })
    .populate({ path: 'courses.courseOffering', populate: { path: 'course', select: 'courseCode name' } })
    .populate({ path: 'courses.lectureSlots', populate: instructorOf })
    .populate({ path: 'courses.tutorialSlots', populate: instructorOf })
    .populate({ path: 'courses.labSlots', populate: instructorOf })
    .lean();
  if (!schedule) return { error: 'no-schedule' };

  if (isAdvising && schedule.status && schedule.status !== 'Processed') return { error: 'not-processed' };
  if (isAdvising && !schedule.status) {
    const latest = (await d.getLatestActions([student._id], term._id)).get(String(student._id));
    if (d.getWorkflowState('Advising', latest?.action).status !== 'Processed') return { error: 'not-processed' };
  }

  const sessions = [];
  for (const assignment of schedule.courses || []) {
    const course = assignment.courseOffering?.course;
    if (!course) continue;
    for (const slot of [...(assignment.lectureSlots || []), ...(assignment.tutorialSlots || []), ...(assignment.labSlots || [])]) {
      if (!slot) continue;
      sessions.push({
        courseCode: course.courseCode,
        courseName: course.name,
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        instructor: slot.instructor?.fullName || '',
      });
    }
  }
  return { term, sessions };
}

module.exports = { TIMEZONE, firstOccurrence, buildEvents, loadSyncableSchedule };
