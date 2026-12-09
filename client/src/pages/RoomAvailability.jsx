import { useEffect, useMemo, useState } from 'react'
import api from '../api/axios'
import '../features/student-workflow/StudentCards.css'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

// Feature 02: timetable availability only. Results do not mean that a room is unlocked or authorized for use.

const quiet = { feedback: false }
const messageOf = (error) => error.response?.data?.message || error.message
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function dayForDate(date) {
  if (!date) return ''
  return DAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()]
}

function isConsecutive(previous, next) {
  return previous.endTime === next.startTime
}

export default function RoomAvailability() {
  const [terms, setTerms] = useState(null)
  const [termId, setTermId] = useState('')
  const [dateMode, setDateMode] = useState('weekday')
  const [day, setDay] = useState('Sunday')
  const [date, setDate] = useState('')
  const [searchMode, setSearchMode] = useState('slots')
  const [slot, setSlot] = useState('1')
  const [slotCount, setSlotCount] = useState('1')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [building, setBuilding] = useState('')
  const [reload, setReload] = useState(0)
  const [loadedOptions, setLoadedOptions] = useState({ key: '', data: null })
  const [loadedResult, setLoadedResult] = useState({ key: '', data: null })
  const [failure, setFailure] = useState({ key: '', message: '' })

  const optionsKey = `${termId}|${reload}`
  const selectedDay = dateMode === 'date' ? dayForDate(date) : day
  const resultKey = `${termId}|${selectedDay}|${dateMode === 'date' ? date : ''}|${searchMode}|${slot}|${slotCount}|${startTime}|${endTime}|${building}|${reload}`
  const options = loadedOptions.key === optionsKey ? loadedOptions.data : null
  const result = loadedResult.key === resultKey ? loadedResult.data : null
  const error = [`terms|${reload}`, optionsKey, resultKey].includes(failure.key) ? failure.message : ''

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

  const slotOptions = options?.slots ?? []
  const startIndex = slotOptions.findIndex((option) => String(option.number) === slot)
  const consecutiveCounts = useMemo(() => {
    if (startIndex < 0) return []
    const available = [1]
    for (let index = startIndex + 1; index < slotOptions.length; index += 1) {
      if (!isConsecutive(slotOptions[index - 1], slotOptions[index])) break
      available.push(available.length + 1)
    }
    return available
  }, [startIndex, slotOptions])
  useEffect(() => {
    if (!consecutiveCounts.includes(Number(slotCount))) setSlotCount('1')
  }, [consecutiveCounts, slotCount])
  const noTimetable = options && slotOptions.length === 0
  const canSearch = Boolean(
    options && selectedDay && options.days.includes(selectedDay) && (searchMode === 'custom' || !noTimetable) &&
    (searchMode === 'slots'
      ? consecutiveCounts.includes(Number(slotCount))
      : startTime && endTime && startTime < endTime)
  )

  useEffect(() => {
    if (!canSearch) return undefined
    let active = true
    const params = new URLSearchParams({ term: termId })
    if (dateMode === 'date') params.set('date', date)
    else params.set('day', day)
    if (searchMode === 'slots') {
      params.set('startSlot', slot)
      params.set('slotCount', slotCount)
    } else {
      params.set('startTime', startTime)
      params.set('endTime', endTime)
    }
    if (building) params.set('building', building)
    api.get(`/rooms/availability?${params}`, quiet)
      .then(({ data }) => { if (active) setLoadedResult({ key: resultKey, data }) })
      .catch((err) => { if (active) setFailure({ key: resultKey, message: messageOf(err) }) })
    return () => { active = false }
  }, [canSearch, termId, day, date, dateMode, searchMode, slot, slotCount, startTime, endTime, resultKey])

  const visibleRooms = result?.rooms ?? []
  const when = result && `${result.date ? `${result.date} (${result.day})` : result.day}, ${result.period.label} (${result.period.startTime}–${result.period.endTime})`

  return (
    <div className="page">
      <PageHeader
        title="Room availability"
        description="Find rooms with no class assigned during a selected time. This checks the academic timetable only; it does not mean a room is unlocked or authorized for use."
      />

      <div className="form-grid">
        <label className="field">
          <span className="field-label">Term</span>
          <select value={termId} onChange={(event) => setTermId(event.target.value)} disabled={!terms}>
            {!terms && <option value="">Loading terms…</option>}
            {terms?.map((term) => <option key={term.id} value={term.id}>{term.name}{term.isCurrent ? ' (current)' : ''}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Choose by</span>
          <select value={dateMode} onChange={(event) => setDateMode(event.target.value)}>
            <option value="weekday">Weekday</option>
            <option value="date">Date</option>
          </select>
        </label>
        {dateMode === 'date' ? (
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
        ) : (
          <label className="field">
            <span className="field-label">Weekday</span>
            <select value={day} onChange={(event) => setDay(event.target.value)} disabled={!options}>
              {(options?.days ?? [day]).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Check time</span>
          <select value={searchMode} onChange={(event) => setSearchMode(event.target.value)} disabled={!options}>
            <option value="slots">Teaching slot(s)</option>
            <option value="custom">Custom time / after-hours</option>
          </select>
        </label>
        {searchMode === 'slots' ? (
          <>
            <label className="field">
              <span className="field-label">Starting slot</span>
              <select value={slot} onChange={(event) => setSlot(event.target.value)} disabled={!options || noTimetable}>
                {!options && <option value="">Loading slots…</option>}
                {noTimetable && <option value="">No slots this term</option>}
                {slotOptions.map((option) => (
                  <option key={option.number} value={option.number}>{option.label} · {option.startTime}–{option.endTime}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Consecutive slots</span>
              <select value={slotCount} onChange={(event) => setSlotCount(event.target.value)} disabled={consecutiveCounts.length < 2}>
                {consecutiveCounts.map((count) => (
                  <option key={count} value={count}>{count} {count === 1 ? 'slot' : 'slots'}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <label className="field">
              <span className="field-label">Start time</span>
              <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">End time</span>
              <input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
            </label>
          </>
        )}
        <label className="field">
          <span className="field-label">Building</span>
          <select value={building} onChange={(event) => setBuilding(event.target.value)} disabled={!result}>
            <option value="">All buildings</option>
            {result?.buildings.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>

      {searchMode === 'custom' && (
        <p className="text-muted mt-2">The check compares this exact interval with published teaching slots, including slots after the usual teaching day.</p>
      )}

      {error && <ErrorNotice title="Room availability could not be loaded" error={error} onRetry={() => setReload((value) => value + 1)} />}

      {!error && noTimetable && searchMode === 'slots' && (
        <EmptyState title="No timetable for this term">
          This term has no published course offerings yet, so it has no teaching slots to compare. Choose another term.
        </EmptyState>
      )}

      {!error && options && !canSearch && !(noTimetable && searchMode === 'slots') && (
        <EmptyState title={dateMode === 'date' && !date ? 'Choose a date' : selectedDay && !options.days.includes(selectedDay) ? 'Choose a study day' : searchMode === 'custom' ? 'Choose a valid time range' : 'Choose a valid slot range'}>
          {dateMode === 'date' && !date ? 'Select a date to check the timetable.' : selectedDay && !options.days.includes(selectedDay) ? `The date must fall on ${options.days.join(', ')}.` : 'The end time must be after the start time, or choose a consecutive range available in the timetable.'}
        </EmptyState>
      )}

      {!error && canSearch && !result && <Loading label="Checking rooms…" />}

      {!error && result && (
        <>
          <p className="staff-count">
            {visibleRooms.length} {visibleRooms.length === 1 ? 'room has' : 'rooms have'} no class on {when}{building ? ` in ${building}` : ''} · {result.occupiedCount} of {result.totalRooms} rooms are in use
          </p>

          {visibleRooms.length === 0 ? (
            <EmptyState boxed={false} title="No free rooms at this time">
              {building ? `No rooms in ${building} are free` : 'Every room is in use'} during {when}. Try another time or building.
            </EmptyState>
          ) : (
            <div className="student-records">
              {visibleRooms.map((room) => (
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
