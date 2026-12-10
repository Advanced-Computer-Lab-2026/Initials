import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import Icon from '../../components/Icon'
import { cairoToIso, dateTimeLabel, dayLabel, rangeLabel, timeLabel, toMinutes } from './cairoFormat'
import { BookedIllustration, ClosedSlotIllustration, RelaxIllustration } from './EvaluationsIllustration'
import SlotRail, { STAFF_STATUSES } from './SlotRail'
import StaffSlotDetails from './StaffSlotDetails'
import exportEvaluationPdf from './exportEvaluationPdf'
import './Evaluations.css'
import './ProjectEvaluationPage.css'

const statusTones = { free: 'success', busy: 'warning', taken: 'danger', closed: 'neutral' }
const statusLabels = { free: 'Available', busy: 'Schedule conflict', taken: 'Already booked', closed: 'Closed' }
const formatWindow = slot => `${dateTimeLabel(slot.start)} to ${timeLabel(slot.end)} · ${slot.room}`
const blankWindow = () => ({ date: '', startTime: '', endTime: '' })

function PublicationForm({ endpoint, rooms, teams, event, published, start, end, mutate, saving }) {
  const required = teams.length
  const largest = Math.max(...teams.map(team => team.members.length))
  const smallest = Math.min(...teams.map(team => team.members.length))
  const [minimum, setMinimum] = useState(1)
  const [maximum, setMaximum] = useState(largest)
  const [room, setRoom] = useState('')
  const [slotMinutes, setMinutes] = useState(15)
  const [windows, setWindows] = useState([blankWindow])
  const [preview, setPreview] = useState(null)
  const [problem, setProblem] = useState('')
  function update(i, key, value) {
    setPreview(null)
    setWindows(current => current.map((window, index) => index === i ? { ...window, [key]: value } : window))
  }
  function generate(event) {
    event.preventDefault()
    setProblem('')
    const clock = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    const generated = windows.flatMap(window => {
      const start = toMinutes(window.startTime)
      const end = toMinutes(window.endTime)
      return Array.from({ length: Math.max(0, Math.floor((end - start) / slotMinutes)) }, (_, index) => {
        const from = start + slotMinutes * index
        return { date: window.date, from: clock(from), to: clock(from + slotMinutes) }
      })
    }).map(slot => ({
      ...slot, start: cairoToIso(slot.date, slot.from), end: cairoToIso(slot.date, slot.to),
    })).sort((a, b) => a.start.localeCompare(b.start))
    if (!generated.length || generated.length > 500 || windows.some(window => window.endTime <= window.startTime)
      || generated.some((slot, index) => slot.start < start || slot.end > end || new Date(slot.start) <= new Date()
        || index > 0 && slot.start < generated[index - 1].end)) {
      setPreview(null)
      setProblem('Choose future, non-overlapping times within the evaluation period.')
      return
    }
    setPreview(generated)
  }
  const remaining = Math.max(0, required - published)
  return <section className="panel panel-body project-evaluation-panel" id="publish-project-slots">
    <h2>Publish evaluation slots</h2>
    <p className="muted">{required} assigned teams · {published} published slots · All times are in Cairo</p>
    <p><strong>Publish slots before</strong> {dateTimeLabel(start)} Cairo time</p>
    <p className="muted">Evaluation window {dateTimeLabel(start)} to {dateTimeLabel(end)}</p>
    {problem && <ErrorNotice error={problem} />}
    <form onSubmit={generate}>
      <div className="project-evaluation-fields">
        <label className="field">Room<select required value={room} onChange={event => { setRoom(event.target.value); setPreview(null) }}>
          <option value="">Choose a room</option>{rooms.map(code => <option key={code}>{code}</option>)}
        </select></label>
        <label className="field">Minutes per slot<input type="number" min={5} max={240} required value={slotMinutes}
          onChange={event => { setMinutes(Number(event.target.value)); setPreview(null) }} /></label>
      </div>
      <fieldset className="eval-fieldset project-evaluation-fields">
        <legend>Attendance per team</legend>
        {event ? <p>{event.minTeamSize}–{event.maxTeamSize} attendees. These limits apply to additional slots.</p> : <>
          <label className="field">Minimum attendees<select value={minimum} onChange={change => {
            setMinimum(Number(change.target.value)); setPreview(null)
          }}>
            {Array.from({ length: Math.min(smallest, maximum) }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
          </select></label>
          <label className="field">Maximum attendees<select value={maximum} onChange={change => {
            setMaximum(Number(change.target.value)); setPreview(null)
          }}>
            {Array.from({ length: largest - minimum + 1 }, (_, i) => <option key={minimum + i}>{minimum + i}</option>)}
          </select></label>
        </>}
      </fieldset>
      {windows.map((window, index) => <fieldset key={index} className="project-evaluation-fields">
        <legend>Time window {index + 1}</legend>
        <label className="field">Date<input type="date" required value={window.date} onChange={event => update(index, 'date', event.target.value)} /></label>
        <label className="field">Start<input type="time" required value={window.startTime} onChange={event => update(index, 'startTime', event.target.value)} /></label>
        <label className="field">End<input type="time" required value={window.endTime} onChange={event => update(index, 'endTime', event.target.value)} /></label>
        {windows.length > 1 && <button className="btn btn-secondary btn-sm" type="button" onClick={() => {
          setPreview(null); setWindows(current => current.filter((_, i) => i !== index))
        }}>Remove window</button>}
      </fieldset>)}
      <div className="project-evaluation-actions">
        <button className="btn btn-secondary" type="button" disabled={windows.length >= 30}
          onClick={() => { setPreview(null); setWindows(current => [...current, blankWindow()]) }}>Add time window</button>
        <button className="btn btn-primary" type="submit">Preview slots</button>
      </div>
    </form>
    {preview && <div className="project-evaluation-preview">
      <h3>{preview.length} generated · {remaining} more required</h3>
      <Badge tone={preview.length && preview.length >= remaining ? 'success' : 'warning'}>
        {preview.length && preview.length >= remaining ? 'Enough slots' : 'Generate more slots'}
      </Badge>
      <ul>{preview.map((slot, index) => <li key={index}>{slot.date} · {slot.from}–{slot.to} · {room}</li>)}</ul>
      <button className="btn btn-primary" type="button" disabled={saving || !preview.length || preview.length < remaining}
        onClick={async () => {
          if (await mutate('post', endpoint + '/slots', {
            room, windows, slotMinutes,
            ...(!event && { minAttendees: minimum, maxAttendees: maximum }),
          }, 'Evaluation slots published.')) setPreview(null)
        }}>Publish slots</button>
    </div>}
  </section>
}

function StaffProjectEvaluation({ data, isTa, endpoint, saving, mutate, notice, error, retry, onError, openAdd }) {
  const [showAdd, setShowAdd] = useState(openAdd && isTa)
  const [selectedId, setSelectedId] = useState(null)
  const [cancelId, setCancelId] = useState(null)
  const [replacementTimes, setReplacementTimes] = useState('')
  const getName = id => data.students.find(member => member._id === id)?.fullName
    || data.names.find(person => person._id === id)?.fullName || 'Unassigned'
  const evaluatorByEvent = new Map(data.events.map(event => [event._id, event.createdBy]))
  const timetable = data.slots.map(slot => ({
    ...slot, status: slot.team ? 'booked' : slot.status === 'closed'
      ? new Date(slot.start) <= new Date() ? 'past' : 'closed' : 'open',
  })).sort((a, b) => new Date(a.start) - new Date(b.start))
  const slot = timetable.find(item => item._id === selectedId) || timetable.find(item => item.team) || timetable[0]
  const team = slot && data.teams.find(item => item._id === slot.team)
  const unbooked = data.teams.filter(item => !item.booking)
  const booked = data.teams.length - unbooked.length
  const beforeDeadline = data.bookingOpen && new Date(data.evaluationStart) > new Date()
  const canAdd = isTa && data.teams.length > 0 && beforeDeadline

  return <div className="page evaluations-page">
    <PageHeader title={data.title} backTo="/evaluations" backLabel="Back to evaluations"
      description={data.course.courseCode + ' · ' + data.course.name}
      actions={<>
        {canAdd && <button className="btn btn-primary" type="button" aria-expanded={showAdd}
          onClick={() => setShowAdd(value => !value)}>{showAdd ? 'Hide slot setup' : 'Add slots'}</button>}
        <button className="btn btn-secondary" type="button" onClick={() =>
          exportEvaluationPdf({ project: data, person: getName }).catch(onError)}>Export PDF</button>
      </>} />
    {error && <ErrorNotice error={error} onRetry={retry} />}
    {notice && <Notice tone="success">{notice}</Notice>}
    {!data.distributed && <Notice>{data.finalized ? 'Waiting for eligible TAs to be assigned to the course.' : 'Teams are assigned after formation ends.'}</Notice>}
    {isTa && !beforeDeadline && <Notice>Slot publishing closed when student booking ended.</Notice>}
    <dl className="eval-stats">
      <div><dt>Student booking closes (Cairo)</dt><dd><small>{dateTimeLabel(data.evaluationStart)}</small></dd></div>
      <div><dt>Teams booked</dt><dd>{booked} <small>of {data.teams.length}</small></dd></div>
      <div><dt>Still to book</dt><dd>{unbooked.length}</dd></div>
      <div><dt>Published slots</dt><dd>{timetable.length}</dd></div>
    </dl>
    {showAdd && canAdd && <PublicationForm endpoint={endpoint} rooms={data.rooms}
        teams={data.teams} event={data.events[0]} published={timetable.filter(slot => ['open', 'booked'].includes(slot.status)).length}
        start={data.evaluationStart} end={data.evaluationEnd} mutate={mutate} saving={saving} />}
      <section className="eval-section">
        <header className="eval-section-header">
          <h2>Timetable</h2>
        </header>
        {!slot ? <EmptyState title="No slots published yet" />
          : <SlotRail slots={timetable} selectedId={slot._id} onSelect={id => { setSelectedId(id); setCancelId(null) }}
            statuses={STAFF_STATUSES} label="Evaluation timetable">
            <StaffSlotDetails slot={slot} evaluator={getName(evaluatorByEvent.get(slot.event))} />
            {team ? <>
              <div className="eval-booked-roster">
              <div>
              <h4 className="eval-attendee-heading">Attending team members ({team.booking.attendees.length})</h4>
              <ul className="eval-members">
                {team.booking.attendees.map(id => {
                  const attendee = data.students.find(person => person._id === id)
                  return <li key={id}><span className="eval-avatar" aria-hidden="true">{getName(id).slice(0, 1)}</span>
                    <span><strong>{getName(id)}</strong><small>{[attendee?.studentId, attendee?.email].filter(Boolean).join(' · ')}</small></span>
                  </li>
                })}
              </ul>
              <p className="muted">{team.booking.automatic ? 'Automatically assigned' : 'Booked by ' + getName(team.booking.bookedBy)}</p>
              </div>
              <BookedIllustration />
              </div>
              {team.booking.conflicts?.length > 0 && <Notice>{team.booking.conflicts.map(item => getName(item.student) + ' · ' + item.type + ' conflict').join(', ')}</Notice>}
              {isTa && data.bookingOpen && <div className="eval-cancel">
                <button type="button" className="btn btn-danger btn-sm" disabled>Cancel booking</button>
                <p className="muted">You can cancel after {dateTimeLabel(data.evaluationStart)} Cairo time.</p>
              </div>}
              {isTa && !data.bookingOpen && <div className="eval-cancel">
                {cancelId === slot._id ? <>
                  <label className="field">
                    <span className="field-label">When are you available instead?</span>
                    <textarea rows={4} required maxLength={1000} value={replacementTimes} disabled={saving}
                      onChange={event => setReplacementTimes(event.target.value)} />
                    <span className="field-hint">List the date and time for each option in Cairo time. Every team member will be asked to reply with the times that work for them.</span>
                  </label>
                  <div className="project-evaluation-actions">
                    <button type="button" className="btn btn-danger btn-sm" disabled={saving || !replacementTimes.trim()} onClick={async () => {
                      if (await mutate('delete', endpoint + '/booking', {
                        teamId: team._id, replacementTimes: replacementTimes.trim(),
                      }, 'Booking cancelled. The team will receive your replacement times.')) setCancelId(null)
                    }}>Cancel and notify team</button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setCancelId(null)}>Keep booking</button>
                  </div>
                </> : <button type="button" className="btn btn-danger btn-sm" onClick={() => {
                  setReplacementTimes(''); setCancelId(slot._id)
                }}>Cancel booking</button>}
              </div>}
            </> : <div className="eval-idle">
              {slot.status === 'open' ? <RelaxIllustration /> : <ClosedSlotIllustration />}
              <p className="eval-busy-note">{slot.status === 'open' ? 'No team has booked this slot yet.'
                : slot.status === 'past' ? 'This time passed without a booking.' : 'This slot is closed.'}</p>
            </div>}
          </SlotRail>}
      </section>
      <section className="panel panel-body project-evaluation-panel">
        <div className="project-evaluation-heading"><h2>Teams without a booking</h2>
          {isTa && unbooked.length > 0 && data.bookingOpen && data.events.length > 0 && <button type="button"
            className="btn btn-secondary btn-sm" disabled={saving} onClick={() =>
              mutate('post', endpoint + '/reminders', {}, 'Booking reminders queued.')}>Remind unbooked teams</button>}
        </div>
        {!unbooked.length ? <p className="muted">{booked ? 'Every assigned team has booked.' : 'No teams yet.'}</p>
          : <ul className="project-unbooked-teams">{unbooked.map(item => <li key={item._id} className="project-evaluation-line">
            <div><strong>{item.members.map(getName).join(', ')}</strong>
              <p>{item.evaluator ? 'Evaluator ' + getName(item.evaluator) : 'No evaluator assigned'}</p>
              {item.issue && <p>{item.issue}</p>}
            </div>
            <Badge tone={item.issue ? 'warning' : 'neutral'}>{item.issue?.startsWith('Booking cancelled') ? 'Booking cancelled' : 'Unbooked'}</Badge>
          </li>)}</ul>}
      </section>
  </div>
}

export function ProjectEvaluation({ projectId, standalone = false }) {
  const { user } = useAuth()
  const [query] = useSearchParams()
  const isStudent = user.role === 'student'
  const endpoint = '/course-projects/' + projectId + '/evaluation'
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState(null)
  const [rescheduling, setRescheduling] = useState(false)
  const [candidate, setCandidate] = useState(null)
  const focusedReminder = useRef(false)
  const confirmation = useRef(null)
  const attendeeKey = (selected ?? (isStudent ? data?.teams[0]?.booking?.attendees : null))?.join(',') || ''
  const [loadedAttendees, setLoadedAttendees] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.get(endpoint, { signal: controller.signal, feedback: false, params: { attendees: attendeeKey } })
      .then(response => {
        if (!controller.signal.aborted) { setData(response.data); setLoadedAttendees(attendeeKey) }
      })
      .catch(requestError => { if (!controller.signal.aborted) setError(requestError) })
    return () => controller.abort()
  }, [endpoint, attendeeKey, attempt])

  useEffect(() => {
    const refresh = () => { if (!document.hidden) setAttempt(value => value + 1) }
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const allSlots = data?.slots
  const slots = useMemo(() => new Map(allSlots?.map(slot => [slot._id, slot])), [allSlots])
  const person = id => data?.students.find(student => student._id === id)?.fullName
    || data?.names.find(user => user._id === id)?.fullName || 'Team member'
  const team = isStudent ? data?.teams[0] : null
  const confirmed = team?.booking && slots.get(team.booking.slot)
  const selection = selected ?? team?.booking?.attendees ?? []

  useEffect(() => {
    const target = query.get('view') === 'slots' && data && document.getElementById('publish-project-slots')
    if (target && !focusedReminder.current) {
      target.scrollIntoView({ block: 'start' })
      focusedReminder.current = true
    }
  }, [query, data])

  useEffect(() => {
    if (candidate) confirmation.current?.focus()
  }, [candidate])

  async function mutate(method, path, body, message) {
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const response = await api({ method, url: path, data: body, feedback: false })
      if (isStudent && path === endpoint + '/booking') {
        setSelected(response.data.booking.attendees)
        setRescheduling(false)
      }
      setNotice(message)
      setCandidate(null)
      return true
    } catch (requestError) {
      setError(requestError)
      return false
    } finally {
      setSaving(false)
      setAttempt(value => value + 1)
    }
  }

  if (!data) return error ? <ErrorNotice error={error} onRetry={() => { setError(null); setAttempt(value => value + 1) }} /> : <Loading label="Loading project evaluation…" />
  if (!isStudent) return <StaffProjectEvaluation data={data} isTa={user.role === 'ta'} endpoint={endpoint}
    saving={saving} mutate={mutate} notice={notice} error={error} openAdd={query.get('view') === 'slots'}
    onError={setError} retry={() => { setError(null); setAttempt(value => value + 1) }} />
  const evaluatorEvent = data.events.find(event => event.createdBy === team?.evaluator)
  const canBookOrMove = team && data.bookingOpen && (!team.booking || team.booking.bookedBy === (user.id || user._id))
  const showBookingOptions = canBookOrMove && (!confirmed || rescheduling)
  const visibleSlots = confirmed ? data.slots.filter(slot => !slot.yours) : data.slots
  const maximumAttendees = team && evaluatorEvent && Math.min(team.members.length, evaluatorEvent.maxTeamSize)
  const validAttendance = evaluatorEvent && selection.length >= evaluatorEvent.minTeamSize && selection.length <= maximumAttendees
  const checking = attendeeKey !== loadedAttendees
  const readyToChooseTime = validAttendance && !checking
  const cancelled = !confirmed && team?.issue?.startsWith('Booking cancelled')
  const conflictOptions = canBookOrMove && !checking
    && visibleSlots.some(slot => slot.status === 'busy' && slot.bookable)

  return <div className={standalone ? 'page evaluations-page' : 'project-evaluation-inline'}>
    {standalone && <PageHeader title={data.title} description={data.course.courseCode + ' · ' + data.course.name}
      backTo="/evaluations" backLabel="Back to evaluations" />}
    {!confirmed && !cancelled && <p className="muted">Evaluation period {dateTimeLabel(data.evaluationStart)} to {dateTimeLabel(data.evaluationEnd)} Cairo time</p>}
    {error && <ErrorNotice error={error} onRetry={() => { setError(null); setAttempt(value => value + 1) }} />}
    {notice && <Notice tone="success">{notice}</Notice>}
    {isStudent && !team && <Notice>You need an existing project team to book an evaluation.</Notice>}
    {isStudent && team && !evaluatorEvent && data.bookingOpen && <Notice>Your assigned TA has not published evaluation slots yet. You will be able to book once your TA publishes them.</Notice>}
    {isStudent && !confirmed && !cancelled && !data.bookingOpen && <Notice>Student booking has closed. Contact your assigned TA for help.</Notice>}

    {cancelled && <section className="panel panel-body project-cancelled-booking" aria-labelledby="project-cancelled-heading">
      <span className="project-cancelled-icon" aria-hidden="true"><Icon name="calendar" /></span>
      <div className="project-cancelled-content">
        <h2 id="project-cancelled-heading">Evaluation booking cancelled</h2>
        {team.evaluator && <p className="muted">Evaluator <strong>{person(team.evaluator)}</strong></p>}
        <p>Open the cancellation notification to see the replacement times. Tell your evaluator which times work for your team.</p>
      </div>
    </section>}

    {team && !cancelled && <section className="panel panel-body project-evaluation-panel">
      <div className="project-evaluation-heading">
        <h2>{confirmed ? 'Your team’s evaluation' : 'Evaluation booking'}</h2>
        {confirmed && <Badge tone="success">Confirmed</Badge>}
      </div>
      {confirmed && <>
        <div className="project-booking-summary">
          <div className="project-booking-time">
            <Icon name="calendar" />
            <p>{dayLabel(confirmed.start)}</p>
            <strong>{rangeLabel(confirmed.start, confirmed.end)}</strong>
            <small>Cairo time</small>
          </div>
          <dl className="project-booking-details">
            <div><dt>Room</dt><dd>{confirmed.room}</dd></div>
            <div><dt>Evaluator</dt><dd>{person(team.evaluator)}</dd></div>
            <div className="project-booking-attendees"><dt>Attending</dt><dd>
              <ul>{team.booking.attendees.map(id => <li key={id}>{person(id)}</li>)}</ul>
            </dd></div>
          </dl>
        </div>
        <div className="project-booking-footer">
          <p className="muted">{team.booking.automatic ? 'Automatically assigned' : 'Booked by ' + person(team.booking.bookedBy)}</p>
          {canBookOrMove && <button type="button" className={rescheduling ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
            disabled={saving} onClick={() => {
              setSelected(team.booking.attendees)
              setCandidate(null)
              setRescheduling(!rescheduling)
            }}>{rescheduling ? 'Keep current booking' : 'Reschedule'}</button>}
        </div>
        {team.booking.conflicts?.length > 0 && <Notice>{team.booking.conflicts.map(item => person(item.student) + ' has a ' + item.type + ' conflict').join(', ')}</Notice>}
      </>}
      {!confirmed && team.evaluator && <p className="muted">Evaluator <strong>{person(team.evaluator)}</strong></p>}
      {team.issue && <Notice>{team.issue}</Notice>}
      {showBookingOptions && evaluatorEvent && <fieldset className="project-evaluation-attendees">
        <legend>{confirmed && isStudent ? 'Attendees for the new time' : 'Choose who will attend'}</legend>
        <p className="project-attendee-limit muted">Select {evaluatorEvent.minTeamSize}–{maximumAttendees} attendees. {selection.length} selected.</p>
        {team.members.map(id => <label className="choice" key={id}>
          <input type="checkbox" checked={selection.includes(id)}
            disabled={!selection.includes(id) && selection.length >= maximumAttendees}
            onChange={() => { setCandidate(null); setSelected(selection.includes(id) ? selection.filter(item => item !== id) : [...selection, id]) }} />
          <span><strong>{person(id)}</strong><small>{data.students.find(item => item._id === id)?.studentId}</small></span>
        </label>)}
      </fieldset>}
      {candidate && <Notice>
        <div ref={confirmation} tabIndex={-1} className="project-evaluation-confirm">
          <strong>{(confirmed ? 'Move' : 'Book') + ' your team’s evaluation for ' + formatWindow(candidate) + '?'}</strong>
          <p>Attending {selection.map(person).join(', ')}</p>
          {candidate.conflicts?.length > 0 && <p>
            Schedule conflicts for {candidate.conflicts.map(item => person(item.student) + ' (' + item.type + ')').join(', ')}.
          </p>}
          <div className="project-evaluation-actions">
            <button className="btn btn-primary" disabled={saving || !canBookOrMove || checking || !validAttendance}
              type="button" onClick={() => mutate(
                confirmed ? 'patch' : 'post', endpoint + '/booking',
                { slotId: candidate._id, attendees: selection },
                confirmed ? 'Booking rescheduled.' : 'Evaluation booked.',
              )}>Confirm</button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setCandidate(null)}>Back</button>
          </div>
        </div>
      </Notice>}
    </section>}
    {showBookingOptions && visibleSlots.length === 0 && confirmed && <Notice>No replacement times have been published.</Notice>}
    {showBookingOptions && visibleSlots.length > 0 && <section className="panel panel-body project-evaluation-panel">
      <div className="project-evaluation-heading">
        <h2>{confirmed ? 'Choose a new time' : 'Choose an evaluation time'}</h2>
        <span className="muted">Cairo time</span>
      </div>
      <div className="project-slot-guidance" role="status">
        {checking ? 'Checking schedules for the selected attendees…'
          : !validAttendance ? 'Select the required number of attendees to see which times you can book.' : ''}
      </div>
      {conflictOptions && <Notice>No conflict-free times are available for these attendees. Review the conflicts before booking.</Notice>}
      <ul className="project-evaluation-slots">
        {visibleSlots.map(slot => <li key={slot._id} className="project-slot-option">
          <div className="project-slot-time"><strong>{rangeLabel(slot.start, slot.end)}</strong>
            <span className="muted">{dayLabel(slot.start)} · {slot.room}</span>
            {readyToChooseTime && slot.conflicts.length > 0 && <p>{slot.conflicts.map(item => person(item.student) + ' · ' + item.type + ' conflict').join(', ')}</p>}
          </div>
          <div className="project-slot-actions">
          {(readyToChooseTime || !['free', 'busy'].includes(slot.status)) &&
            <Badge tone={slot.yours ? 'success' : statusTones[slot.status]}>
              {slot.yours ? 'Your booking' : statusLabels[slot.status]}
            </Badge>}
          {canBookOrMove && !slot.yours && readyToChooseTime && slot.bookable && <button type="button" className="btn btn-primary btn-sm"
            disabled={saving}
            onClick={() => setCandidate(slot)}>{slot.status === 'busy' && slot.bookable
              ? confirmed ? 'Move with conflicts' : 'Book with conflicts'
              : confirmed ? 'Move here' : 'Book slot'}</button>}
          </div>
        </li>)}
      </ul>
    </section>}
  </div>
}

export default function ProjectEvaluationPage() {
  const { projectId } = useParams()
  return <ProjectEvaluation key={projectId} projectId={projectId} standalone />
}
