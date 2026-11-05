export const WEEK_DAYS = [
  'Saturday',
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

export const SESSION_TYPES = ['lecture', 'tutorial', 'lab'];

export const TYPE_LABEL = {
  lecture: 'Lecture',
  tutorial: 'Tutorial',
  lab: 'Lab',
};

export function typeKey(type) {
  return String(type).toLowerCase();
}

export function toMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + (minutes || 0);
}

export function timeRange(session) {
  return `${session.startTime}–${session.endTime}`;
}

export function sortSessions(sessions) {
  return [...sessions].sort(
    (first, second) =>
      WEEK_DAYS.indexOf(first.day) - WEEK_DAYS.indexOf(second.day) ||
      toMinutes(first.startTime) - toMinutes(second.startTime),
  );
}

// Returns the ids of overlapping sessions plus readable conflict pairs.
export function findConflicts(sessions) {
  const ids = new Set();
  const pairs = [];

  for (let i = 0; i < sessions.length; i++) {
    for (let j = i + 1; j < sessions.length; j++) {
      const a = sessions[i];
      const b = sessions[j];
      const overlap =
        a.day === b.day &&
        toMinutes(a.startTime) < toMinutes(b.endTime) &&
        toMinutes(b.startTime) < toMinutes(a.endTime);

      if (overlap) {
        ids.add(a.id);
        ids.add(b.id);
        pairs.push([a, b]);
      }
    }
  }

  return { ids, pairs };
}

// Convert a populated Slot (slot.courseOffering.course) into the
// session shape the backend uses for Req 31 / Req 34.
export function slotToSession(slot) {
  const course = slot.courseOffering?.course;
  return {
    id: slot._id ?? slot.id,
    courseCode: course?.courseCode ?? 'Unknown',
    courseName: course?.name ?? '',
    type: typeKey(slot.type),
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
  };
}

export function daysOffFor(sessions) {
  const busy = new Set(sessions.map((session) => session.day));
  return WEEK_DAYS.filter((day) => !busy.has(day));
}
