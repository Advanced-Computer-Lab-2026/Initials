// Time helpers for the evaluation scheduler. Every date and time a user types means Cairo time,
// whatever time zone the server runs in. Egypt has summer time, so the offset is worked out per date.
const TIME_ZONE = 'Africa/Cairo';

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE, hourCycle: 'h23', weekday: 'long',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

// The Cairo calendar parts of a moment: { year, month, day, hour, minute, weekday }.
function cairoParts(date) {
  const parts = Object.fromEntries(partsFormat.formatToParts(new Date(date)).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour), minute: Number(parts.minute), weekday: parts.weekday,
  };
}

// "13:45" -> 825 (minutes after midnight).
function toMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
}

// "2026-12-13" + "10:30" (Cairo) -> the real moment as a Date.
function cairoToDate(day, time) {
  const [year, month, date] = day.split('-').map(Number);
  const wanted = Date.UTC(year, month - 1, date) + toMinutes(time) * 60000;
  let guess = wanted;
  // Twice, so a date next to a summer-time change still lands on the right hour.
  for (let i = 0; i < 2; i += 1) {
    const p = cairoParts(guess);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return new Date(guess);
}

// Weekday name and minutes after midnight of a moment, in Cairo.
function cairoWeekday(date) { return cairoParts(date).weekday; }
function cairoMinutes(date) { const p = cairoParts(date); return p.hour * 60 + p.minute; }

// Two time ranges overlap when each one starts before the other ends.
function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

module.exports = { TIME_ZONE, cairoParts, toMinutes, cairoToDate, cairoWeekday, cairoMinutes, overlaps };