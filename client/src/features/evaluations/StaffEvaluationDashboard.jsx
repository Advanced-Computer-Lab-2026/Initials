import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import Icon from '../../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { getErrorMessage } from '../../utils/feedback'
import { cairoToIso, courseLabel, dateTimeLabel, rangeLabel, shortDayLabel } from './cairoFormat'
import { RoomsEditor, WindowsEditor, emptyWindow, slotsPerRoom, windowProblem } from './EvaluationFields'
import { addSlots, getDashboard, getTeamSuggestions, sendReminders, staffCancelBooking } from './evaluationApi'
import { AllBookedIllustration, BookedIllustration, ClosedSlotIllustration, RelaxIllustration } from './EvaluationsIllustration'
import exportEvaluationPdf from './exportEvaluationPdf'
import SlotRail, { STAFF_STATUSES } from './SlotRail'
import StaffSlotDetails from './StaffSlotDetails'
import './Evaluations.css'
import './ProjectEvaluationPage.css'

function MemberList({ members, leaderId }) {
  return (
    <ul className="eval-members">
      {members.map((member) => (
        <li key={member._id}>
          <span className="eval-avatar" aria-hidden="true">{(member.fullName || '?').slice(0, 1)}</span>
          <span><span className="eval-member-name"><strong>{member.fullName}</strong>{String(member._id) === String(leaderId) && <Badge tone="success">Leader</Badge>}</span>
            <small>{[member.studentId, member.email].filter(Boolean).join(' · ')}</small></span>
        </li>
      ))}
    </ul>
  )
}

function BookedRoster({ team }) {
  return <div className="eval-booked-roster">
    <div>
      <h4 className="eval-attendee-heading">Attending team members ({team.members?.length ?? 0})</h4>
      <MemberList members={team.members || []} leaderId={team.leader?._id} />
    </div>
    <BookedIllustration />
  </div>
}

function BookedSlotDetail({ eventId, slot, canCancel, deadline, onChanged }) {
  const [replacementTimes, setReplacementTimes] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const team = slot.team

  async function cancel(event) {
    event.preventDefault()
    if (busy || !canCancel || !replacementTimes.trim()) return
    setBusy(true)
    setError('')
    try {
      const data = await staffCancelBooking(eventId, team._id, replacementTimes.trim())
      onChanged(data.message)
    } catch (cancelError) {
      setError(getErrorMessage(cancelError))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <BookedRoster team={team} />
    {canCancel && editing ? <form className="eval-cancel" onSubmit={cancel}>
      <label className="field">
        <span className="field-label">When are you available instead?</span>
        <textarea rows={4} required maxLength={1000} value={replacementTimes} disabled={busy}
          onChange={event => setReplacementTimes(event.target.value)} />
        <span className="field-hint">Enter each option with its date and time in Cairo. The whole team will be asked to tell you which times work for them.</span>
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="project-evaluation-actions">
        <button type="submit" className="btn btn-danger btn-sm" disabled={busy || !replacementTimes.trim()}>
          {busy ? 'Cancelling…' : 'Cancel and notify team'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setEditing(false)}>Keep booking</button>
      </div>
    </form> : <div className="eval-cancel">
      <button type="button" className="btn btn-danger btn-sm" disabled={!canCancel} onClick={() => setEditing(true)}>Cancel booking</button>
      {!canCancel && <p className="muted">You can cancel after {dateTimeLabel(deadline)} Cairo time.</p>}
    </div>}
  </>
}

// For a team that asked for more slots: new times when every member and the room are free,
// worked out from the members' class schedules on the evaluation's days. One click adds a range.
function TeamSuggestions({ event, team, onAdded }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState('')

  useEffect(() => {
    getTeamSuggestions(event._id, team._id).then(setData).catch((loadError) => setError(getErrorMessage(loadError)))
  }, [event._id, team._id])

  async function add(range) {
    const key = `${range.date}-${range.startTime}-${range.room}`
    setAdding(key); setError('')
    try {
      const result = await addSlots(event._id, { windows: [{ date: range.date, startTime: range.startTime, endTime: range.endTime }], rooms: [range.room] })
      onAdded(result.message)
    } catch (addError) {
      setError(getErrorMessage(addError)); setAdding('')
    }
  }

  if (error) return <div className="eval-suggest"><Notice tone="error">{error}</Notice></div>
  if (!data) return <div className="eval-suggest"><p className="muted">Checking the team’s schedules…</p></div>
  return (
    <div className="eval-suggest">
      <p className="eval-suggest-title"><Icon name="calendar" />Suggested times when the whole team is free</p>
      {data.suggestions.length === 0
        ? <p className="muted">No free time for the whole team between 08:00 and 18:00 on the evaluation days, in rooms {event.rooms.join(', ')}. Use Add slots to offer times on another day.</p>
        : (
          <ul className="eval-suggest-list">
            {data.suggestions.map((range) => {
              const key = `${range.date}-${range.startTime}-${range.room}`
              return (
                <li key={key}>
                  <span>
                    <strong>{shortDayLabel(cairoToIso(range.date, '12:00'))} · {range.startTime}–{range.endTime}</strong>
                    <small>{range.room} · {range.slots} {range.slots === 1 ? 'slot' : 'slots'} of {event.slotMinutes} min</small>
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(adding)} onClick={() => add(range)}>
                    <Icon name="plus" />{adding === key ? 'Adding…' : 'Add'}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
    </div>
  )
}

function AddSlotsPanel({ event, onAdded }) {
  const [windows, setWindows] = useState([emptyWindow()])
  const [rooms, setRooms] = useState(event.rooms || [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const count = slotsPerRoom(windows, event.slotMinutes) * rooms.length

  async function submit(e) {
    e.preventDefault()
    const problem = rooms.length === 0 ? 'Add at least one room.' : windowProblem(windows)
    if (problem) { setError(problem); return }
    setBusy(true); setError('')
    try {
      const data = await addSlots(event._id, { windows, rooms })
      setWindows([emptyWindow()])
      onAdded(`${data.slotsCreated} slots added${data.slotsSkipped ? `, ${data.slotsSkipped} skipped because of clashes` : ''}.${data.teamsAnswered ? ` ${data.teamsAnswered} ${data.teamsAnswered === 1 ? 'team' : 'teams'} that asked for more slots can now book and ${data.teamsAnswered === 1 ? 'was' : 'were'} notified.` : ''}`)
    } catch (addError) {
      setError(getErrorMessage(addError))
    } finally { setBusy(false) }
  }

  return (
    <section className="panel" aria-label="Add evaluation slots">
      <header className="panel-header"><p className="eval-panel-lead">For teams that find no common time.</p></header>
      <form className="panel-body eval-slot-setup" onSubmit={submit} noValidate>
        <RoomsEditor id="add-slot-rooms" rooms={rooms} disabled={busy} onChange={setRooms} />
        <WindowsEditor idPrefix="add-window" windows={windows} disabled={busy} onChange={setWindows} />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || count === 0}>{busy ? 'Adding…' : `Add ${count} ${count === 1 ? 'slot' : 'slots'}`}</button>
        </div>
      </form>
    </section>
  )
}

export default function StaffEvaluationDashboard({ id }) {
  const location = useLocation()
  const { user } = useAuth()
  const isTa = user.role === 'ta'
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [message, setMessage] = useState(() => {
    const created = location.state?.created
    return created && `Evaluation created with ${created.slotsCreated} slots${created.slotsSkipped ? ` (${created.slotsSkipped} skipped because of clashes)` : ''}. ${created.studentsNotified} enrolled students were notified.`
  })
  const [working, setWorking] = useState('')
  const [showAdd, setShowAdd] = useState(false)

  const load = useCallback(() => getDashboard(id).then((d) => { setData({ ...d, loadedAt: Date.now() }); setError(null) }).catch(setError), [id])
  useEffect(() => { load() }, [load])
  const bookingDeadline = data?.event.registrationDeadline
  useEffect(() => {
    if (!bookingDeadline) return undefined
    const delay = new Date(bookingDeadline) - Date.now()
    if (delay <= 0) return undefined
    const timer = window.setTimeout(load, Math.min(delay + 50, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [bookingDeadline, load])

  const slots = useMemo(() => {
    // Past/open is judged at load time, so the list does not change between renders.
    return (data?.slots || []).map((slot) => ({ ...slot, status: slot.team ? 'booked' : slot.closedReason ? 'closed' : new Date(slot.start) <= data.loadedAt ? 'past' : 'open' }))
  }, [data])
  const selected = slots.find((s) => String(s._id) === String(selectedId)) || slots.find(slot => slot.team) || slots[0]

  async function act(kind, run) {
    setWorking(kind); setMessage('')
    try { await run() } catch (actionError) { setMessage({ error: getErrorMessage(actionError) }) } finally { setWorking('') }
  }
  const remind = () => act('remind', async () => setMessage((await sendReminders(id)).message))
  const exportPdf = () => act('pdf', () => exportEvaluationPdf(data))
  const changed = (text) => { setMessage(text); load() }

  if (error) return <div className="page evaluations-page"><ErrorNotice error={error} title="This evaluation could not be loaded" onRetry={load} /></div>
  if (!data) return <div className="page evaluations-page"><Loading label="Loading the evaluation…" /></div>

  const { event, summary, teamsWithoutBooking } = data
  const closed = event.status !== 'Open' || new Date(event.registrationDeadline) < data.loadedAt
  const requests = teamsWithoutBooking.filter((t) => t.slotRequest)

  return (
    <div className="page evaluations-page">
      <PageHeader backTo="/evaluations" backLabel="Back to evaluations"
        title={`${courseLabel(event)} | ${event.title}`}
        description={`${event.courseOffering?.course?.name || ''} · Registration ${closed ? 'closed' : 'closes'} ${dateTimeLabel(event.registrationDeadline)}`}
        actions={<>
          {isTa && !closed && <button type="button" className="btn btn-primary" aria-expanded={showAdd}
            onClick={() => setShowAdd(value => !value)}>{showAdd ? 'Hide slot setup' : 'Add slots'}</button>}
          {isTa && <button type="button" className="btn btn-secondary" disabled={!!working || summary.booked === 0} onClick={remind}
            title="Sends each booked team its own date, time and room">
            <Icon name="bell" />{working === 'remind' ? 'Sending…' : 'Remind booked teams'}
          </button>}
          <button type="button" className="btn btn-secondary" disabled={!!working} onClick={exportPdf}>
            <Icon name="download" />{working === 'pdf' ? 'Preparing PDF…' : 'Export PDF'}
          </button>
        </>} />

      {message && (typeof message === 'string'
        ? <Notice tone="success" action={<button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setMessage('')}><Icon name="close" /></button>}>{message}</Notice>
        : <Notice tone="error">{message.error}</Notice>)}

      {isTa && requests.length > 0 && !closed && (
        <Notice tone="info" title={`${requests.length} ${requests.length === 1 ? 'team asks' : 'teams ask'} for more slots`}
          action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAdd(true)}><Icon name="plus" />Add slots</button>}>
          No current slot works for every member of {requests.map((t) => `${t.leader?.fullName}’s team`).join(', ')}. They are notified when you add slots that fit them.
        </Notice>
      )}

      <dl className="eval-stats">
        <div><dt>Slots booked</dt><dd>{summary.booked} <small>of {summary.slots}</small></dd></div>
        <div><dt>Teams registered</dt><dd>{summary.teams}</dd></div>
        <div><dt>Teams without a booking</dt><dd>{summary.teamsWithoutBooking}</dd></div>
        <div><dt>Students booked</dt><dd>{summary.studentsBooked}</dd></div>
      </dl>

      {showAdd && isTa && !closed && <AddSlotsPanel event={event} onAdded={(text) => { changed(text); setShowAdd(false) }} />}
        <section className="eval-section">
          <header className="eval-section-header"><h2>Timetable</h2></header>
          {!selected ? <EmptyState title="No slots published yet" /> : (
            <SlotRail slots={slots} selectedId={selected._id} onSelect={setSelectedId} statuses={STAFF_STATUSES} label="Evaluation timetable">
              {selected && <>
                <StaffSlotDetails slot={selected} />
                {selected.status === 'booked'
                  ? isTa ? <BookedSlotDetail key={selected._id} eventId={event._id} slot={selected} deadline={event.registrationDeadline}
                    canCancel={new Date(event.registrationDeadline) <= data.loadedAt} onChanged={changed} />
                    : <BookedRoster team={selected.team} />
                  : selected.status === 'closed'
                    ? <><p className="eval-detail-state is-taken"><Icon name="close" />This slot closed after its booking was cancelled.</p><div className="eval-idle"><ClosedSlotIllustration /><p className="eval-busy-note">Reason: “{selected.closedReason}”</p></div></>
                  : selected.status === 'past'
                    ? <p className="muted">This time passed without a booking.</p>
                    : <div className="eval-idle"><RelaxIllustration /><p className="eval-busy-note">No team has booked this slot yet.</p></div>}
              </>}
            </SlotRail>
          )}
        </section>
        <section className="panel panel-body project-evaluation-panel">
          <h2>Teams without a booking</h2>
            {teamsWithoutBooking.length === 0 ? (
              <div className="eval-allbooked">
                {summary.teams > 0 && <AllBookedIllustration />}
                <strong>{summary.teams === 0 ? 'No teams have registered yet' : 'Every registered team has booked'}</strong>
                <p>{summary.teams === 0 ? 'Teams appear here once they register and until they book a slot.' : `All ${summary.teams} ${summary.teams === 1 ? 'team has' : 'teams have'} a slot. Nothing to chase.`}</p>
              </div>
            ) : (
              <ul className="project-unbooked-teams">
                {teamsWithoutBooking.map((team) => (
                  <li key={team._id} className="project-evaluation-line">
                    <div>
                      <strong>{team.leader?.fullName}’s team</strong>
                      <p>{team.members.map((m) => m.fullName).join(', ')}</p>
                      {team.slotRequest && <p className="eval-request-note">Asked for more slots {dateTimeLabel(team.slotRequest.at)}{team.slotRequest.note ? `: “${team.slotRequest.note}”` : ''}</p>}
                      {isTa && team.slotRequest && !closed && <TeamSuggestions event={event} team={team} onAdded={changed} />}
                    </div>
                    {team.slotRequest ? <Badge tone="warning">Requested more slots</Badge>
                      : team.staffCancellation ? <Badge tone="warning">Booking cancelled</Badge> : <Badge tone="neutral">Unbooked</Badge>}
                  </li>
                ))}
              </ul>
            )}
        </section>
    </div>
  )
}
