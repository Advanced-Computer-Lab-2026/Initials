import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import DataTable from '../components/DataTable'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'
import './RoomAvailability.css'

const TIME_MODES = [['slots', 'Academic slots'], ['custom', 'Custom time range'], ['afterHours', 'After teaching hours']]
const EMPTY = { term: '', day: '', timeMode: 'slots', slot: '', count: 1, start: '', end: '', building: '', roomType: '', capacity: '' }
const errorMessage = (error) => error.response?.data?.message || error.message
const timeRange = ({ startTime, endTime }) => startTime + '–' + (endTime === '24:00' ? 'midnight' : endTime)

function SelectField({ label, value, choices, onChange, placeholder, disabled }) {
  return <label className="room-finder-field">
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
      {placeholder && <option value="">{placeholder}</option>}
      {choices.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>
}

export default function RoomAvailability() {
  const [form, setForm] = useState(EMPTY)
  const [terms, setTerms] = useState(null)
  const [termsError, setTermsError] = useState('')
  const [termsRetry, setTermsRetry] = useState(0)
  const [metadata, setMetadata] = useState(null)
  const [metadataRetry, setMetadataRetry] = useState(0)
  const [search, setSearch] = useState(null)
  const inFlight = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/schedule-lookups/terms', { signal: controller.signal, feedback: false })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        setTerms(data.terms)
        setTermsError('')
        setForm(previous => previous.term ? previous : { ...previous, term: data.terms.find(term => term.isCurrent)?.id ?? '' })
      })
      .catch(error => { if (!controller.signal.aborted) setTermsError(errorMessage(error)) })
    return () => controller.abort()
  }, [termsRetry])

  useEffect(() => {
    if (!form.term) return
    const term = form.term
    const controller = new AbortController()
    api.get('/rooms/slot-options', { params: { term }, signal: controller.signal, feedback: false })
      .then(({ data }) => { if (!controller.signal.aborted) setMetadata({ term, data }) })
      .catch(error => { if (!controller.signal.aborted) setMetadata({ term, error: errorMessage(error) }) })
    return () => controller.abort()
  }, [form.term, metadataRetry])

  useEffect(() => () => inFlight.current?.abort(), [])

  function clearResults() {
    inFlight.current?.abort()
    setSearch(null)
  }

  function update(values) {
    clearResults()
    setForm(previous => ({ ...previous, ...values }))
  }

  function reset() {
    clearResults()
    setForm({ ...EMPTY, term: terms?.find(term => term.isCurrent)?.id ?? '' })
  }

  const currentMetadata = metadata?.term === form.term ? metadata : null
  const options = currentMetadata?.data
  const slots = options?.slots ?? []
  const startIndex = slots.findIndex(slot => String(slot.number) === form.slot)
  const consecutive = []
  if (startIndex >= 0) {
    for (const item of slots.slice(startIndex)) {
      if (consecutive.at(-1)?.endTime > item.startTime) break
      consecutive.push(item)
    }
  }
  const afterHours = options?.afterHoursByDay?.[form.day]
  const validCustom = Boolean(form.start && form.end && form.start < form.end)
  const validCapacity = !form.capacity || (/^\d+$/.test(form.capacity) && Number.isSafeInteger(Number(form.capacity)) && Number(form.capacity) > 0)
  const timeReady = ({
    slots: startIndex >= 0 && form.count <= consecutive.length,
    custom: validCustom,
    afterHours: Boolean(afterHours),
  })[form.timeMode]
  const canSearch = options?.hasSchedule && options.days.includes(form.day) && timeReady && validCapacity

  async function findRooms(event) {
    event.preventDefault()
    if (!canSearch || search?.loading) return
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    setSearch({ loading: true })
    const params = { term: form.term, day: form.day, mode: form.timeMode }
    if (form.timeMode === 'slots') Object.assign(params, { startSlot: form.slot, slotCount: form.count })
    if (form.timeMode === 'custom') Object.assign(params, { startTime: form.start, endTime: form.end })
    if (form.building) params.building = form.building
    if (form.roomType) params.roomType = form.roomType
    if (form.capacity) params.minCapacity = form.capacity
    try {
      const { data } = await api.get('/rooms/availability', { params, signal: controller.signal, feedback: false })
      if (!controller.signal.aborted) setSearch({ result: data })
    } catch (error) {
      if (!controller.signal.aborted) setSearch({ error: errorMessage(error) })
    }
  }

  const result = search?.result
  return <div className="page room-finder">
    <PageHeader title="Room availability" description="Check which rooms are free on your semester timetable. Physical access is handled separately." />
    <form className="room-finder-panel" onSubmit={findRooms}>
      <section className="room-finder-group" aria-labelledby="room-when-heading">
        <h2 id="room-when-heading">Semester and time</h2>
        {termsError && <ErrorNotice title="Could not load semesters" error={termsError}
          onRetry={() => { setTermsError(''); setTermsRetry(value => value + 1) }} />}
        <div className="room-finder-fields">
          <SelectField label="Academic semester" value={form.term} placeholder={!terms ? 'Loading semesters…' : 'Select a semester'}
            choices={(terms ?? []).map(term => [term.id, term.name + (term.isCurrent ? ' (active)' : '')])}
            onChange={term => update({ term, slot: '', count: 1 })} disabled={!terms?.length} />
          <SelectField label="Weekday" value={form.day} placeholder="Select a weekday"
            choices={(options?.days ?? []).map(day => [day, day])} onChange={day => update({ day })} disabled={!options} />
        </div>
        {form.term && !currentMetadata && <Loading label="Loading the semester timetable…" />}
        {currentMetadata?.error && <ErrorNotice title="Could not load the timetable" error={currentMetadata.error}
          onRetry={() => { setMetadata(null); setMetadataRetry(value => value + 1) }} />}
        {options && !options.hasSchedule && <p className="room-finder-note" role="status">No room assignments are recorded for this semester. Choose another semester.</p>}
        <fieldset className="room-finder-time">
          <legend>Search by</legend>
          <div className="room-finder-choices">
            {TIME_MODES.map(([key, label]) => <label className="room-finder-choice" key={key}>
              <input type="radio" name="room-time-mode" checked={form.timeMode === key} onChange={() => update({ timeMode: key })} />
              <strong>{label}</strong>
            </label>)}
          </div>
        </fieldset>
        {form.timeMode === 'slots' && <div className="room-finder-fields">
          <SelectField label="Starting slot" value={startIndex < 0 ? '' : form.slot} placeholder="Select a slot"
            choices={slots.map(slot => [slot.number, slot.label + ' · ' + timeRange(slot)])}
            onChange={slot => update({ slot, count: 1 })} disabled={slots.length === 0} />
          <SelectField label="Through" value={consecutive.length ? form.count : ''}
            placeholder={consecutive.length ? undefined : 'Select a starting slot first'} disabled={consecutive.length < 2}
            choices={consecutive.map((slot, index) => [index + 1, slot.label + ' · ends ' + slot.endTime])}
            onChange={count => update({ count: Number(count) })} />
        </div>}
        {form.timeMode === 'custom' && <>
          <div className="room-finder-fields">
            <label className="room-finder-field"><span>Start time</span><input type="time" value={form.start} onChange={event => update({ start: event.target.value })} /></label>
            <label className="room-finder-field"><span>End time</span><input type="time" value={form.end} onChange={event => update({ end: event.target.value })} /></label>
          </div>
          {form.start && form.end && !validCustom && <p className="room-finder-note" role="status">Choose an end time after the start time.</p>}
        </>}
        {form.timeMode === 'afterHours' && <p className="room-finder-note">
          {afterHours ? timeRange(afterHours) + '. Check physical access separately.'
            : form.day && options ? 'No teaching hours are recorded for this weekday.' : 'Select a weekday to see its after-hours range.'}
        </p>}
      </section>
      <section className="room-finder-group" aria-labelledby="room-preferences-heading">
        <h2 id="room-preferences-heading">Room preferences <small>Optional</small></h2>
        <div className="room-finder-fields">
          <SelectField label="Building" value={form.building} placeholder="Any"
            choices={(options?.buildings ?? []).map(building => [building, building])} onChange={building => update({ building })} />
          <SelectField label="Room type" value={form.roomType} placeholder="Any"
            choices={(options?.roomTypes ?? []).map(roomType => [roomType, roomType])} onChange={roomType => update({ roomType })} />
          <label className="room-finder-field"><span>Minimum seats</span>
            <input type="number" min="1" step="1" list="room-capacities" placeholder="Any" value={form.capacity}
              aria-invalid={!validCapacity} onChange={event => update({ capacity: event.target.value })} />
            <datalist id="room-capacities">{options?.capacities.map(value => <option key={value} value={value} />)}</datalist>
          </label>
        </div>
      </section>
      <div className="room-finder-actions">
        <button type="button" className="btn btn-secondary" onClick={reset}>Reset</button>
        <button type="submit" className="btn btn-primary" disabled={!canSearch || search?.loading}>Find Available Rooms</button>
      </div>
    </form>
    {search && <section className="room-finder-panel room-finder-results" aria-label="Availability results">
      {search.loading ? <Loading label="Checking room availability…" />
        : search.error ? <ErrorNotice title="Availability could not be verified" error={search.error} />
          : <>
            <h2>{result.rooms.length} {result.rooms.length === 1 ? 'available room' : 'available rooms'}</h2>
            <p className="room-finder-note">{result.term.name} · {result.day} · {timeRange(result.period)}</p>
            {result.rooms.length === 0 ? <EmptyState title="No rooms match these requirements">Try a different time or broaden your room preferences.</EmptyState> :
              <DataTable layout="list" noun="rooms">
                <caption className="sr-only">Rooms available throughout the requested period</caption>
                <thead><tr>{['Room', 'Building', 'Room type', 'Seats', 'Requested time', 'Status'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{result.rooms.map(room => <tr key={room.id}>
                  <td><strong>{room.code}</strong></td><td>{room.building || 'Unclassified'}</td><td>{room.roomType || 'Unclassified'}</td>
                  <td>{room.capacity ?? 'Not recorded'}</td><td>{timeRange(result.period)}</td>
                  <td><span className="room-finder-available">Available</span></td>
                </tr>)}</tbody>
              </DataTable>}
          </>}
    </section>}
  </div>
}