import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Icon from '../../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { getErrorMessage } from '../../utils/feedback'
import { cairoToIso, courseLabel, dateTimeLabel, dayLabel, rangeLabel, shortDayLabel } from './cairoFormat'
import { RoomsEditor, WindowsEditor, emptyWindow, slotsPerRoom, windowProblem } from './EvaluationFields'
import { addSlots, getDashboard, getTeamAlternatives, getTeamSuggestions, sendReminders, staffCancelBooking } from './evaluationApi'
import { AllBookedIllustration, ClosedSlotIllustration, RelaxIllustration } from './EvaluationsIllustration'
import exportEvaluationPdf from './exportEvaluationPdf'
import SlotRail, { STAFF_STATUSES, SlotLegend } from './SlotRail'
import './Evaluations.css'

const FILTERS = [['all', 'All slots'], ['booked', 'Booked'], ['open', 'Open']]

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

function BookedSlotDetail({ eventId, slot, closed, onChanged }) {
  const [reason, setReason] = useState('')
  const [options, setOptions] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [offered, setOffered] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const team = slot.team

  // The other slots where every member of this team is free; the staff must offer at least one.
  // A failed check is shown as an error with Retry, never as "no other time fits".
  const loadOptions = useCallback(() => getTeamAlternatives(eventId, team._id)
    .then((d) => { setOptions(d.slots); setLoadError(null) })
    .catch((e) => { setOptions(null); setLoadError(e) }), [eventId, team._id])
  useEffect(() => { loadOptions() }, [loadOptions])

  const toggle = (slotId) => setOffered((list) => list.includes(slotId) ? list.filter((x) => x !== slotId) : [...list, slotId])
  const ready = reason.trim() && offered.length > 0
  const allOffered = Boolean(options?.length) && offered.length === options.length

  async function cancel(event) {
    event.preventDefault()
    if (!ready) return
    setBusy(true); setError('')
    try {
      const data = await staffCancelBooking(eventId, team._id, reason.trim(), offered)
      onChanged(data.message)
    } catch (cancelError) {
      setError(getErrorMessage(cancelError)); setBusy(false)
      setOffered([]); loadOptions() // a slot may have been taken meanwhile
    }
  }

  return (
    <>
      <MemberList members={team.members || []} leaderId={team.leader?._id} />
      <form className="eval-cancel" onSubmit={cancel}>
        <label className="field" htmlFor="staff-cancel-reason"><span className="field-label">Cancel this booking</span>
          <textarea id="staff-cancel-reason" rows={2} value={reason} disabled={busy} placeholder="Reason sent to the team, e.g. the room is no longer available"
            onChange={(e) => setReason(e.target.value)} />
        </label>
        <fieldset className="eval-fieldset eval-offer">
          <legend className="field-label">Offer other times</legend>
          <p className="field-hint">Only times when every member of this team is free. The team can book one of them, even after the deadline. This slot will be closed.</p>
          {loadError ? <ErrorNotice error={loadError} title="The team’s free times could not be checked" onRetry={() => { setLoadError(null); loadOptions() }} />
            : options === null ? <Loading label="Checking the team’s schedule…" />
            : options.length === 0 ? (
              <Notice tone="error" title="No other time fits this team">
                {closed
                  ? 'Registration has closed, so no new slots can be added. This booking can’t be cancelled, because there is no other time to offer the team.'
                  : 'Add more slots in the “Add more slots” tab first, then cancel.'}
              </Notice>
            )
            : <>
              <label className="eval-offer-all">
                <input type="checkbox" disabled={busy} checked={allOffered}
                  ref={(input) => { if (input) input.indeterminate = offered.length > 0 && !allOffered }}
                  onChange={() => setOffered(allOffered ? [] : options.map((o) => o._id))} />
                Select all <span className="eval-offer-count">{offered.length} of {options.length} selected</span>
              </label>
              <ul className="eval-offer-list">
                {options.map((option) => (
                  <li key={option._id}>
                    <label>
                      <input type="checkbox" checked={offered.includes(option._id)} disabled={busy} onChange={() => toggle(option._id)} />
                      <span className="eval-offer-text"><strong>{rangeLabel(option.start, option.end)}</strong><small>{shortDayLabel(option.start)} · {option.room}</small></span>
                    </label>
                  </li>
                ))}
              </ul>
            </>}
        </fieldset>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn btn-danger btn-sm" disabled={busy || !ready}>
          {busy ? 'Cancelling…' : offered.length ? `Cancel and offer ${offered.length} ${offered.length === 1 ? 'time' : 'times'}` : 'Cancel booking and notify team'}
        </button>
      </form>
    </>
  )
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
        ? <p className="muted">No free time for the whole team between 08:00 and 18:00 on the evaluation days, in rooms {event.rooms.join(', ')}. Add slots on another day in the “Add more slots” tab.</p>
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
    <section className="panel" role="tabpanel" id="staff-panel-add" aria-labelledby="staff-tab-add">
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
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [filter, setFilter] = useState('all')
  const [message, setMessage] = useState(() => {
    const created = location.state?.created
    return created && `Evaluation created with ${created.slotsCreated} slots${created.slotsSkipped ? ` (${created.slotsSkipped} skipped because of clashes)` : ''}. ${created.studentsNotified} enrolled students were notified.`
  })
  const [working, setWorking] = useState('')
  const [tab, setTab] = useState('timetable')

  const load = useCallback(() => getDashboard(id).then((d) => { setData({ ...d, loadedAt: Date.now() }); setError(null) }).catch(setError), [id])
  useEffect(() => { load() }, [load])

  const slots = useMemo(() => {
    // Past/open is judged at load time, so the list does not change between renders.
    return (data?.slots || []).map((slot) => ({ ...slot, status: slot.team ? 'booked' : slot.closedReason ? 'closed' : new Date(slot.start) <= data.loadedAt ? 'past' : 'open' }))
  }, [data])
  const counts = slots.reduce((sum, s) => ({ ...sum, [s.status]: (sum[s.status] || 0) + 1 }), {})
  const shown = filter === 'all' ? slots : slots.filter((s) => s.status === filter)
  const selected = shown.find((s) => String(s._id) === String(selectedId)) || shown[0]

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
          <button type="button" className="btn btn-secondary" disabled={!!working || summary.booked === 0} onClick={remind}
            title="Sends each booked team its own date, time and room">
            <Icon name="bell" />{working === 'remind' ? 'Sending…' : 'Remind booked teams'}
          </button>
          <button type="button" className="btn btn-primary" disabled={!!working} onClick={exportPdf}>
            <Icon name="download" />{working === 'pdf' ? 'Preparing PDF…' : 'Export PDF'}
          </button>
        </>} />

      {message && (typeof message === 'string'
        ? <Notice tone="success" action={<button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setMessage('')}><Icon name="close" /></button>}>{message}</Notice>
        : <Notice tone="error">{message.error}</Notice>)}

      {requests.length > 0 && !closed && (
        <Notice tone="info" title={`${requests.length} ${requests.length === 1 ? 'team asks' : 'teams ask'} for more slots`}
          action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('add')}><Icon name="plus" />Add more slots</button>}>
          No current slot works for every member of {requests.map((t) => `${t.leader?.fullName}’s team`).join(', ')}. They are notified when you add slots that fit them.
        </Notice>
      )}

      <dl className="eval-stats">
        <div><dt>Slots booked</dt><dd>{summary.booked} <small>of {summary.slots}</small></dd></div>
        <div><dt>Teams registered</dt><dd>{summary.teams}</dd></div>
        <div><dt>Teams without a booking</dt><dd>{summary.teamsWithoutBooking}</dd></div>
        <div><dt>Students booked</dt><dd>{summary.studentsBooked}</dd></div>
      </dl>

      <div className="eval-tabs" role="tablist" aria-label="Evaluation sections">
        <button type="button" role="tab" id="staff-tab-timetable" aria-controls="staff-panel-timetable" aria-selected={tab === 'timetable'} onClick={() => setTab('timetable')}>
          <Icon name="calendar" />Timetable
        </button>
        <button type="button" role="tab" id="staff-tab-teams" aria-controls="staff-panel-teams" aria-selected={tab === 'teams'} onClick={() => setTab('teams')}>
          <Icon name="users" />Teams without a booking<span>{teamsWithoutBooking.length}</span>
        </button>
        {!closed && (
          <button type="button" role="tab" id="staff-tab-add" aria-controls="staff-panel-add" aria-selected={tab === 'add'} onClick={() => setTab('add')}>
            <Icon name="plus" />Add more slots
          </button>
        )}
      </div>

      {tab === 'timetable' && (
        <section className="eval-section" role="tabpanel" id="staff-panel-timetable" aria-labelledby="staff-tab-timetable">
          <header className="eval-section-header">
            <SlotLegend statuses={STAFF_STATUSES} counts={counts} />
            <div className="segmented" role="group" aria-label="Show slots">
              {FILTERS.map(([key, text]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{text}</button>)}
            </div>
          </header>
          {shown.length === 0 && filter !== 'all' ? (
            <div className="panel"><div className="eval-allbooked">
              {filter === 'booked' ? <RelaxIllustration /> : <AllBookedIllustration />}
              <strong>{filter === 'booked' ? 'No team has booked yet' : 'No open slots left'}</strong>
              <p>{filter === 'booked'
                ? 'Booked slots appear here as soon as a team leader books one.'
                : `Every slot is booked, closed or already past.${closed ? '' : ' Add more slots if a team still needs a time.'}`}</p>
              <button type="button" className="btn btn-secondary btn-sm eval-closed-action" onClick={() => setFilter('all')}>Show all slots</button>
            </div></div>
          ) : shown.length === 0 ? <EmptyState title="No slots to show">This evaluation has no slots yet.</EmptyState> : (
            <SlotRail slots={shown} selectedId={selected?._id} onSelect={setSelectedId} statuses={STAFF_STATUSES} label="Evaluation timetable">
              {selected && <>
                <p className="eval-detail-eyebrow">{dayLabel(selected.start)}</p>
                <h3 className="eval-detail-title">{rangeLabel(selected.start, selected.end)} <span>in {selected.room}</span></h3>
                {selected.status === 'booked'
                  ? <BookedSlotDetail key={selected._id} eventId={event._id} slot={selected} closed={closed} onChanged={changed} />
                  : selected.status === 'closed'
                    ? <><p className="eval-detail-state is-taken"><Icon name="close" />Closed after you cancelled the booking here. Teams can't book it.</p><div className="eval-idle"><ClosedSlotIllustration /><p className="eval-busy-note">Reason: “{selected.closedReason}”</p></div></>
                  : selected.status === 'past'
                    ? <p className="muted">This time passed without a booking.</p>
                    : <div className="eval-idle"><RelaxIllustration /><p className="eval-busy-note">No team has booked this slot yet.</p></div>}
              </>}
            </SlotRail>
          )}
        </section>
      )}

      {tab === 'teams' && (
        <section className="panel" role="tabpanel" id="staff-panel-teams" aria-labelledby="staff-tab-teams">
          <div className="panel-body">
            {teamsWithoutBooking.length === 0 ? (
              <div className="eval-allbooked">
                {summary.teams > 0 && <AllBookedIllustration />}
                <strong>{summary.teams === 0 ? 'No teams have registered yet' : 'Every registered team has booked'}</strong>
                <p>{summary.teams === 0 ? 'Teams appear here once they register and until they book a slot.' : `All ${summary.teams} ${summary.teams === 1 ? 'team has' : 'teams have'} a slot. Nothing to chase.`}</p>
              </div>
            ) : (
              <ul className="eval-team-cards">
                {teamsWithoutBooking.map((team) => (
                  <li key={team._id} className={team.slotRequest ? 'has-request' : undefined}>
                    <span className="eval-avatar" aria-hidden="true">{(team.leader?.fullName || '?').slice(0, 1)}</span>
                    <span className="eval-seat-text">
                      <strong>{team.leader?.fullName}’s team</strong>
                      <small>{team.members.map((m) => m.fullName).join(', ')}</small>
                      {team.slotRequest && <small className="eval-request-note">Asked for more slots {dateTimeLabel(team.slotRequest.at)}{team.slotRequest.note ? `: “${team.slotRequest.note}”` : ''}</small>}
                    </span>
                    {team.slotRequest ? <Badge tone="danger">Needs more slots</Badge> : <Badge tone="warning">No slot</Badge>}
                    {team.slotRequest && !closed && <TeamSuggestions event={event} team={team} onAdded={changed} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === 'add' && !closed && <AddSlotsPanel event={event} onAdded={(text) => { changed(text); setTab('timetable') }} />}
    </div>
  )
}
