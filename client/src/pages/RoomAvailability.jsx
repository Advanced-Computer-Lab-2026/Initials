import { useEffect, useMemo, useState } from 'react'
import api from '../api/axios'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

const quiet = { feedback: false }
const messageOf = (error) => error.response?.data?.message || error.message
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAY_MODES = [['weekday', 'Weekday'], ['date', 'Specific date']]
const TIME_MODES = [['slots', 'Teaching slots'], ['custom', 'Custom time']]
const byRoomCode = new Intl.Collator(undefined, { numeric: true })

function dayForDate(date) {
  if (!date) return ''
  return DAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()]
}

const toFilterOptions = (entries) => entries.map(([value, text]) => ({ value, text }))
const preferredTerm = (terms) => (terms?.find((term) => term.isCurrent) ?? terms?.[0])?.id ?? ''
const slotKey = ({ startTime, endTime }) => startTime + '|' + endTime
const roomKey = code => code.normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '')

export default function RoomAvailability() {
  const [terms, setTerms] = useState(null)
  const [selectedTermId, setSelectedTermId] = useState('')
  const [dateMode, setDateMode] = useState('')
  const [day, setDay] = useState('')
  const [date, setDate] = useState('')
  const [searchMode, setSearchMode] = useState('')
  const [slot, setSlot] = useState('')
  const [slotCount, setSlotCount] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [building, setBuilding] = useState('')
  const [roomQuery, setRoomQuery] = useState('')
  const [reload, setReload] = useState(0)
  const [inventory, setInventory] = useState(null)
  const [inventoryError, setInventoryError] = useState('')
  const [loadedOptions, setLoadedOptions] = useState({ key: '', data: null })
  const [loadedResult, setLoadedResult] = useState({ key: '', data: null })
  const [failure, setFailure] = useState({ key: '', message: '' })

  const termId = selectedTermId || preferredTerm(terms)
  const optionsKey = termId
  const selectedDay = dateMode === 'date' ? dayForDate(date) : day
  const customTime = searchMode === 'custom'
  const resultKey = `${termId}|${selectedDay}|${dateMode === 'date' ? date : ''}|${searchMode}|${slot}|${slotCount}|${startTime}|${endTime}`
  const options = loadedOptions.key === optionsKey ? loadedOptions.data : null
  const result = loadedResult.key === resultKey ? loadedResult.data : null
  const filteringTime = Boolean(dateMode || day || searchMode || slot)
  const timetableError = filteringTime && [`terms|${reload}`, optionsKey, resultKey].includes(failure.key) ? failure.message : ''
  const error = inventoryError || timetableError

  useEffect(() => {
    const controller = new AbortController()
    api.get('/rooms', { ...quiet, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        setInventory(data.rooms)
        setInventoryError('')
      })
      .catch((err) => { if (!controller.signal.aborted) setInventoryError(messageOf(err)) })
    return () => controller.abort()
  }, [reload])

  useEffect(() => {
    const refresh = () => { if (!document.hidden) setReload(value => value + 1) }
    const timer = window.setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/schedule-lookups/terms', quiet)
      .then(({ data }) => {
        if (!active) return
        setTerms(data.terms)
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
        setFailure((current) => current.key === optionsKey ? { key: '', message: '' } : current)
        setSlot((current) => data.slots.some((option) => slotKey(option) === current) ? current : '')
      })
      .catch((err) => { if (active) setFailure({ key: optionsKey, message: messageOf(err) }) })
    return () => { active = false }
  }, [termId, optionsKey, reload])

  const slotOptions = options?.slots ?? []
  const startIndex = slotOptions.findIndex((option) => slotKey(option) === slot)
  const consecutiveCounts = useMemo(() => {
    if (startIndex < 0) return []
    const available = [1]
    for (let index = startIndex + 1; index < slotOptions.length; index += 1) {
      if (slotOptions[index - 1].endTime !== slotOptions[index].startTime) break
      available.push(available.length + 1)
    }
    return available
  }, [startIndex, slotOptions])
  useEffect(() => {
    if (options && slotCount && !consecutiveCounts.includes(Number(slotCount))) setSlotCount('')
  }, [options, consecutiveCounts, slotCount])
  const effectiveSlotCount = Number(slotCount || '1')
  const rangeStart = customTime ? startTime : slotOptions[startIndex]?.startTime
  const rangeEnd = customTime ? endTime : slotOptions[startIndex + effectiveSlotCount - 1]?.endTime
  const canSearch = Boolean(
    selectedDay && options?.days.includes(selectedDay) &&
    (customTime ? startTime && endTime && startTime < endTime : consecutiveCounts.includes(effectiveSlotCount))
  )

  useEffect(() => {
    if (!canSearch) return undefined
    const controller = new AbortController()
    const params = new URLSearchParams({ term: termId })
    if (dateMode === 'date') params.set('date', date)
    else params.set('day', day)
    params.set('startTime', rangeStart)
    params.set('endTime', rangeEnd)
    api.get(`/rooms/availability?${params}`, { ...quiet, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return
        setLoadedResult({ key: resultKey, data })
        setFailure((current) => current.key === resultKey ? { key: '', message: '' } : current)
      })
      .catch((err) => { if (!controller.signal.aborted) setFailure({ key: resultKey, message: messageOf(err) }) })
    return () => controller.abort()
  }, [canSearch, termId, day, date, dateMode, rangeStart, rangeEnd, resultKey, reload])

  const rooms = (canSearch ? result?.rooms : inventory) ?? []
  const scopedRooms = building ? rooms.filter((room) => room.building === building) : rooms
  const search = roomKey(roomQuery)
  const visibleRooms = scopedRooms.filter((room) => roomKey(room.code).includes(search))
    .sort((a, b) => byRoomCode.compare(a.code, b.code))
  const buildings = [...new Set(inventory?.map((room) => room.building).filter(Boolean) ?? [])].sort()
  let filterHint
  if (filteringTime && !canSearch && !error) {
    if (terms?.length === 0) filterHint = 'There is no timetable to check yet.'
    else if (selectedDay && options && !options.days.includes(selectedDay)) {
      filterHint = `Choose a date on a study day (${options.days.join(', ')}).`
    } else if (customTime && startTime && endTime && startTime >= endTime) {
      filterHint = 'Choose an end time after the start time.'
    } else if (searchMode === 'slots' && options && !slotOptions.length) {
      filterHint = 'This semester has no teaching slots. Choose Custom time to check a time range.'
    } else filterHint = 'Select a day and time to check timetable availability.'
  }

  function changeDateMode(value) {
    setDateMode(value)
    setDay('')
    setDate('')
  }

  function changeTimeMode(value) {
    setSearchMode(value)
    setSlot('')
    setSlotCount('')
    setStartTime('')
    setEndTime('')
  }

  const filterSetters = {
    term: setSelectedTermId, dateMode: changeDateMode, day: setDay, date: setDate, timeMode: changeTimeMode,
    slot: setSlot, slotCount: setSlotCount, startTime: setStartTime, endTime: setEndTime, building: setBuilding,
  }
  const fields = [
    { key: 'term', label: 'Semester', value: selectedTermId, all: 'Current semester',
      options: (terms ?? []).filter((term) => term.id !== preferredTerm(terms)).map((term) => ({ value: term.id, text: term.name })) },
    { key: 'dateMode', label: 'Choose by', value: dateMode, all: 'Any',
      options: toFilterOptions(DAY_MODES) },
    dateMode === 'date'
      ? { key: 'date', type: 'date', label: 'Date', value: date, all: 'Any' }
      : { key: 'day', label: 'Weekday', value: day, all: 'Any', disabled: !options,
          options: (options?.days ?? []).map((value) => ({ value, text: value })) },
    { key: 'timeMode', label: 'Time', value: searchMode, all: 'Any',
      options: toFilterOptions(TIME_MODES) },
    ...(!customTime ? [
      { key: 'slot', label: 'Starting slot', value: slot, all: 'Any', disabled: !slotOptions.length,
        options: slotOptions.map((option) => ({ value: slotKey(option), text: `${option.label} · ${option.startTime}–${option.endTime}` })) },
      { key: 'slotCount', label: 'Consecutive slots', value: slotCount, all: 'Any', disabled: consecutiveCounts.length < 2,
        options: consecutiveCounts.map((count) => ({ value: String(count), text: `${count} ${count === 1 ? 'slot' : 'slots'}` })) },
    ] : [
      { key: 'startTime', type: 'time', label: 'Start time', value: startTime, all: 'Any' },
      { key: 'endTime', type: 'time', label: 'End time', value: endTime, all: 'Any' },
    ]),
    { key: 'building', label: 'Building', value: building, all: 'Any', disabled: !buildings.length,
      options: buildings.map((value) => ({ value, text: value })) },
  ]

  function resetFilters() {
    setSelectedTermId('')
    setRoomQuery('')
    changeDateMode('')
    changeTimeMode('')
    setBuilding('')
  }

  return (
    <div className="page">
      <PageHeader
        title="Room availability"
        description="Find rooms with no class scheduled during your chosen time. Room access is handled separately."
      />

      <FilterBar
        search={roomQuery}
        onSearch={setRoomQuery}
        searchLabel="Search by room code"
        placeholder="Search by room code"
        searchChip
        filterButtonVariant="primary"
        fields={fields}
        onChange={(key, value) => filterSetters[key](value)}
        onClear={resetFilters}
        clearLabel="Reset filters"
      />

      {error ? (
        <ErrorNotice title="Rooms could not be loaded" error={error} onRetry={() => {
          setInventoryError('')
          setReload((value) => value + 1)
        }} />
      ) : !inventory || (canSearch && !result) ? (
        <Loading label={canSearch ? 'Checking room availability…' : 'Loading rooms…'} />
      ) : filterHint ? <p className="muted" role="status">{filterHint}</p> : (
        <>
          {!scopedRooms.length ? (
            <EmptyState title={canSearch ? 'No rooms available' : 'No rooms in the inventory'}>
              {canSearch ? 'Try a different time or building.' : 'There are no rooms to show for this selection.'}
            </EmptyState>
          ) : !visibleRooms.length ? (
            <EmptyState title="No rooms match that code">Check the room code or clear the search.</EmptyState>
          ) : (
            <DataTable layout="list" noun="rooms">
              <caption className="sr-only">{canSearch ? 'Available rooms for the selected time' : 'Room inventory'}</caption>
              <thead>
                <tr>
                  <th scope="col">Room</th>
                  <th scope="col">Building</th>
                  <th scope="col">Room type</th>
                  <th scope="col">Seats</th>
                </tr>
              </thead>
              <tbody>
                {visibleRooms.map((room) => (
                  <tr key={room.id}>
                    <td><span className="cell-title">{room.code}</span></td>
                    <td>{room.building || '—'}</td>
                    <td>{room.roomType || '—'}</td>
                    <td>{room.capacity ?? 'Not recorded'}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </>
      )}
    </div>
  )
}
