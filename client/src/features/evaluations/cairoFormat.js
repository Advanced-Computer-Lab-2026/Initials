// Evaluation times are Cairo times, whatever time zone the browser is in.
const TIME_ZONE = 'Africa/Cairo'

const dayKeyFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'short' })
const shortDayFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const partsFormat = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

export const dayKey = (value) => dayKeyFormat.format(new Date(value)) // "2026-12-13"
export const dayLabel = (value) => dayFormat.format(new Date(value)) // "Sunday 13 Dec"
export const shortDayLabel = (value) => shortDayFormat.format(new Date(value)) // "Sun 13 Dec"
export const timeLabel = (value) => timeFormat.format(new Date(value)) // "10:30"
export const rangeLabel = (start, end) => `${timeLabel(start)}–${timeLabel(end)}`
export const dateTimeLabel = (value) => (value ? dateTimeFormat.format(new Date(value)) : '—')

export const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number)
  return hours * 60 + minutes
}

// "2026-12-13" + "23:59" in Cairo -> ISO string. Same method as server/utils/cairoTime.js.
export function cairoToIso(day, time) {
  const [year, month, date] = day.split('-').map(Number)
  const wanted = Date.UTC(year, month - 1, date) + toMinutes(time) * 60000
  let guess = wanted
  for (let i = 0; i < 2; i += 1) {
    const p = Object.fromEntries(partsFormat.formatToParts(new Date(guess)).map((part) => [part.type, part.value]))
    guess += wanted - Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute))
  }
  return new Date(guess).toISOString()
}

// Groups slots (already sorted by start) into [{ key, label, slots }] by Cairo day.
export function groupByDay(slots) {
  const days = []
  for (const slot of slots) {
    const key = dayKey(slot.start)
    let day = days[days.length - 1]
    if (!day || day.key !== key) days.push(day = { key, label: dayLabel(slot.start), slots: [] })
    day.slots.push(slot)
  }
  return days
}

export const courseLabel = (event) => event?.courseOffering?.course?.courseCode || 'Course'
