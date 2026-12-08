import { useState } from 'react'
import Icon from '../../components/Icon'
import { toMinutes } from './cairoFormat'

const nextDay = (day) => {
  if (!day) return ''
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export const emptyWindow = () => ({ date: '', startTime: '10:00', endTime: '13:00' })

// How many slots the windows produce per room, the same way the server counts them
// (a last piece shorter than the slot length is dropped).
export function slotsPerRoom(windows, slotMinutes) {
  const length = Number(slotMinutes)
  if (!Number.isInteger(length) || length < 5) return 0
  return windows.reduce((sum, w) => {
    if (!w.date || !w.startTime || !w.endTime) return sum
    const span = toMinutes(w.endTime) - toMinutes(w.startTime)
    return sum + (span > 0 ? Math.floor(span / length) : 0)
  }, 0)
}

export function windowProblem(windows) {
  if (windows.length === 0) return 'Add at least one day.'
  const bad = windows.find((w) => !w.date || !w.startTime || !w.endTime)
  if (bad) return 'Every day needs a date, a start time and an end time.'
  const backwards = windows.find((w) => w.startTime >= w.endTime)
  if (backwards) return `On ${backwards.date} the end time must be after the start time.`
  return ''
}

// Days with a start and end time, in Cairo time.
export function WindowsEditor({ windows, onChange, disabled, idPrefix = 'window' }) {
  const update = (index, patch) => onChange(windows.map((w, i) => (i === index ? { ...w, ...patch } : w)))
  const addDay = () => {
    const last = windows[windows.length - 1]
    onChange([...windows, last ? { ...last, date: nextDay(last.date) } : emptyWindow()])
  }
  return (
    <fieldset className="eval-fieldset" disabled={disabled}>
      <legend className="field-label">Days and times (Cairo time)</legend>
      <div className="eval-windows">
        {windows.map((w, index) => (
          <div className="eval-window-row" key={index}>
            <label className="field" htmlFor={`${idPrefix}-date-${index}`}><span className="field-label">Date</span>
              <input id={`${idPrefix}-date-${index}`} type="date" required value={w.date} onChange={(e) => update(index, { date: e.target.value })} />
            </label>
            <label className="field" htmlFor={`${idPrefix}-start-${index}`}><span className="field-label">From</span>
              <input id={`${idPrefix}-start-${index}`} type="time" required value={w.startTime} onChange={(e) => update(index, { startTime: e.target.value })} />
            </label>
            <label className="field" htmlFor={`${idPrefix}-end-${index}`}><span className="field-label">To</span>
              <input id={`${idPrefix}-end-${index}`} type="time" required value={w.endTime} onChange={(e) => update(index, { endTime: e.target.value })} />
            </label>
            <button type="button" className="icon-button" aria-label={`Remove day ${index + 1}`} disabled={windows.length === 1} onClick={() => onChange(windows.filter((_, i) => i !== index))}>
              <Icon name="close" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={addDay}><Icon name="plus" />Add a day</button>
    </fieldset>
  )
}

// Room codes, entered like teammates' IDs on the student page: type a code, press Enter or Add.
// Each added room is shown as a card that can be removed.
export function RoomsEditor({ rooms, onChange, disabled, id = 'eval-rooms' }) {
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState('')

  const add = () => {
    const typed = draft.split(/[\s,]+/).map((room) => room.trim().toUpperCase()).filter(Boolean)
    if (!typed.length) { setProblem(''); return }
    const accepted = typed.filter((room, i) => !rooms.includes(room) && typed.indexOf(room) === i)
    if (accepted.length) onChange([...rooms, ...accepted])
    setDraft('')
    setProblem(accepted.length < typed.length ? `${typed.filter((room) => rooms.includes(room)).join(', ') || 'That room'} is already added.` : '')
  }

  return (
    <div className="field eval-id-field">
      <label className="eval-id-label" htmlFor={id}>Rooms</label>
      <p className="eval-id-help" id={`${id}-help`}>
        Each room gets its own set of slots, and times when a room has a class are skipped automatically.
      </p>
      <div className="eval-id-row">
        <input id={id} value={draft} disabled={disabled} autoComplete="off" placeholder="C7.301"
          aria-describedby={`${id}-help ${id}-error`} aria-invalid={Boolean(problem)} className={problem ? 'is-invalid' : undefined}
          onChange={(e) => { setDraft(e.target.value); setProblem('') }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } }} />
        <button type="button" className="btn btn-secondary" disabled={disabled || !draft.trim()} onClick={add}><Icon name="plus" />Add</button>
      </div>
      <p id={`${id}-error`} className="eval-id-error" role="alert">{problem}</p>
      {rooms.length === 0
        ? <p className="eval-rooms-empty">No rooms yet. Add at least one.</p>
        : (
          <ul className="eval-seats eval-room-cards" aria-label="Rooms">
            {rooms.map((room) => (
              <li className="eval-seat" key={room}>
                <span className="eval-avatar" aria-hidden="true"><Icon name="home" /></span>
                <span className="eval-seat-text"><strong>{room}</strong></span>
                <button type="button" className="eval-seat-remove" aria-label={`Remove room ${room}`} disabled={disabled} onClick={() => onChange(rooms.filter((r) => r !== room))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
