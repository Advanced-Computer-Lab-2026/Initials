import { useEffect, useState } from 'react'
import api from '../api/axios'
import '../features/student-workflow/StudentCards.css'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

// Feature 02: Room Availability (steps 01–04). Choose a term, a weekday and a teaching slot;
// see every room with no assigned academic slot then. Timetable availability only: no booking.
// Not built yet (left for the rest of the feature): after-hours check, several consecutive
// slots, picking a date instead of a weekday, and a building filter.

const quiet = { feedback: false }
const messageOf = (error) => error.response?.data?.message || error.message

export default function RoomAvailability() {
  const [terms, setTerms] = useState(null)
  const [termId, setTermId] = useState('')
  const [day, setDay] = useState('Sunday')
  const [slot, setSlot] = useState('1')
  const [reload, setReload] = useState(0)
  // Each answer is kept with the selection it belongs to, so a stale one is never shown.
  const [loadedOptions, setLoadedOptions] = useState({ key: '', data: null })
  const [loadedResult, setLoadedResult] = useState({ key: '', data: null })
  const [failure, setFailure] = useState({ key: '', message: '' })

  const optionsKey = `${termId}|${reload}`
  const resultKey = `${termId}|${day}|${slot}|${reload}`
  const options = loadedOptions.key === optionsKey ? loadedOptions.data : null
  const result = loadedResult.key === resultKey ? loadedResult.data : null
  const error = [`terms|${reload}`, optionsKey, resultKey].includes(failure.key) ? failure.message : ''

  // 01: the terms, starting on the current one.
  useEffect(() => {
    let active = true
    api.get('/schedule-lookups/terms', quiet)
      .then(({ data }) => {
        if (!active) return
        setTerms(data.terms)
        setTermId((data.terms.find((term) => term.isCurrent) ?? data.terms[0])?.id ?? '')
      })
      .catch((err) => { if (active) setFailure({ key: `terms|${reload}`, message: messageOf(err) }) })
    return () => { active = false }
  }, [reload])

  // 02: the days and slots of the chosen term's timetable.
  useEffect(() => {
    if (!termId) return undefined
    let active = true
    api.get(`/rooms/slot-options?term=${encodeURIComponent(termId)}`, quiet)
      .then(({ data }) => {
        if (!active) return
        setLoadedOptions({ key: optionsKey, data })
        setSlot((current) => (data.slots.some((option) => String(option.number) === current) ? current : String(data.slots[0]?.number ?? '')))
      })
      .catch((err) => { if (active) setFailure({ key: optionsKey, message: messageOf(err) }) })
    return () => { active = false }
  }, [termId, optionsKey])

  // 03 + 04: changing the term, day or slot refreshes the list.
  const ready = Boolean(options && options.slots.some((option) => String(option.number) === slot))
  useEffect(() => {
    if (!ready) return undefined
    let active = true
    const params = new URLSearchParams({ term: termId, day, slot })
    api.get(`/rooms/availability?${params}`, quiet)
      .then(({ data }) => { if (active) setLoadedResult({ key: resultKey, data }) })
      .catch((err) => { if (active) setFailure({ key: resultKey, message: messageOf(err) }) })
    return () => { active = false }
  }, [ready, termId, day, slot, resultKey])

  const noTimetable = options && options.slots.length === 0
  const when = result && `${result.day}, ${result.slot.label} (${result.slot.startTime}–${result.slot.endTime})`

  return (
    <div className="page">
      <PageHeader
        title="Room availability"
        description="Find rooms with no class assigned at a given day and slot. This only reads the timetable: it doesn’t book a room or mean the room is open."
      />

      <div className="form-grid">
        <label className="field">
          <span className="field-label">Term</span>
          <select value={termId} onChange={(event) => setTermId(event.target.value)} disabled={!terms}>
            {!terms && <option value="">Loading terms…</option>}
            {terms?.map((term) => (
              <option key={term.id} value={term.id}>{term.name}{term.isCurrent ? ' (current)' : ''}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Day</span>
          <select value={day} onChange={(event) => setDay(event.target.value)} disabled={!options}>
            {(options?.days ?? [day]).map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Slot</span>
          <select value={slot} onChange={(event) => setSlot(event.target.value)} disabled={!options || noTimetable}>
            {!options && <option value="">Loading slots…</option>}
            {noTimetable && <option value="">No slots this term</option>}
            {options?.slots.map((option) => (
              <option key={option.number} value={option.number}>{option.label} · {option.startTime}–{option.endTime}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <ErrorNotice title="Room availability could not be loaded" error={error} onRetry={() => setReload((value) => value + 1)} />}

      {!error && noTimetable && (
        <EmptyState title="No timetable for this term">
          This term has no published course offerings yet, so it has no slots to check. Choose another term.
        </EmptyState>
      )}

      {!error && !noTimetable && !result && <Loading label="Checking rooms…" />}

      {!error && result && (
        <>
          <p className="staff-count">
            {result.rooms.length} {result.rooms.length === 1 ? 'room has' : 'rooms have'} no class on {when} · {result.occupiedCount} of {result.totalRooms} rooms are in use
          </p>

          {result.rooms.length === 0 ? (
            <EmptyState boxed={false} title="No free rooms at this time">
              Every room has a class on {when}. Try another slot or day.
            </EmptyState>
          ) : (
            <div className="student-records">
              {result.rooms.map((room) => (
                <article className="student-record" key={room.id} aria-label={`Room ${room.code}`}>
                  <header className="student-record__header">
                    <div className="student-record__identity">
                      <h2 className="student-record__name">{room.code}</h2>
                      <p className="student-record__email">{room.building}</p>
                    </div>
                    <dl className="student-record__academic">
                      <div><dt>Building</dt><dd>{room.building}</dd></div>
                      <div><dt>Room type</dt><dd>{room.roomType}</dd></div>
                      <div><dt>Capacity</dt><dd>{room.capacity ?? 'Not recorded'}</dd></div>
                    </dl>
                  </header>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
