// Helpers for a date box (<input type="date">) whose value ends up in the address bar.

// A finished date: a real calendar day written like 2026-11-05, with a four-digit year.
// While someone types a year, the browser reports 0002-11-05, then 0020-11-05, then 0202-11-05, and only then
// 2026-11-05. Those first three are valid dates but not what was meant, so they do not count as finished.
export function isCompleteDate(text) {
  const match = /^([1-9]\d{3})-(\d{2})-(\d{2})$/.exec(text ?? '')
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// What to do with what a date box reports after a keystroke or a pick from the calendar:
//   { kind: 'apply', value }  a finished date: use it.
//   { kind: 'clear' }         the box was emptied: remove the filter.
//   { kind: 'wait' }          still being typed: do nothing yet, and leave the box alone.
// `badInput` is true while the box holds a half-typed date. The browser then reports an empty value,
// which must not be mistaken for "the box was emptied".
export function readDateBox({ value, badInput }) {
  if (badInput) return { kind: 'wait' }
  if (value === '') return { kind: 'clear' }
  return isCompleteDate(value) ? { kind: 'apply', value } : { kind: 'wait' }
}
