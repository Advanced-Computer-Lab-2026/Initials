import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { getErrorMessage } from '../../utils/feedback'
import { courseLabel, dateTimeLabel, dayLabel, rangeLabel } from './cairoFormat'
import { bookSlot, cancelMyBooking, getCommonSlots, getEvaluation, requestMoreSlots, saveTeam } from './evaluationApi'
import SlotRail, { STUDENT_STATUSES, SlotLegend } from './SlotRail'
import { AllFreeIllustration, BookedIllustration, BusyIllustration, ClosedIllustration, NoMatchIllustration, TakenIllustration, TeamUpIllustration } from './EvaluationsIllustration'
import './Evaluations.css'

const same = (a, b) => String(a?._id ?? a) === String(b?._id ?? b)

// GUC student IDs look like 58-1001 or 64-10001.
const STUDENT_ID = /^\d{2}-\d{4,5}$/

function TeamForm({ event, team, me, onSaved, onCancel }) {
  // `me` comes from the evaluation API, so it always has the student ID; the auth user right after
  // login does not. The auth user is only a fallback.
  const { user: authUser } = useAuth()
  const user = { ...authUser, ...me, _id: me?._id || authUser?._id || authUser?.id }
  const [ids, setIds] = useState(() => (team?.members || []).filter((m) => !same(m, user._id)).map((m) => m.studentId).filter(Boolean))
  const [draft, setDraft] = useState('')
  const [inputError, setInputError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const size = ids.length + 1
  const full = size >= event.maxTeamSize
  const fits = size >= event.minTeamSize && size <= event.maxTeamSize
  const needed = Math.max(event.minTeamSize - size, 0)
  const emptySeats = Math.max(event.maxTeamSize - size, 0)

  // Adds every ID typed or pasted (separated by spaces or commas). Bad IDs stay in the box with a message.
  const add = () => {
    const typed = draft.split(/[\s,]+/).map((id) => id.trim()).filter(Boolean)
    if (!typed.length) { setInputError(''); return }
    const problems = []
    const accepted = []
    for (const id of typed) {
      if (!STUDENT_ID.test(id)) problems.push(`“${id}” is not a student ID. Use the format 61-1005.`)
      else if (user.studentId && id === user.studentId) problems.push('You are already in the team.')
      else if (ids.includes(id) || accepted.includes(id)) problems.push(`${id} is already added.`)
      else if (size + accepted.length >= event.maxTeamSize) problems.push(`The team is full (${event.maxTeamSize} members at most).`)
      else accepted.push(id)
    }
    if (accepted.length) setIds((current) => [...current, ...accepted])
    setDraft(typed.filter((id) => !accepted.includes(id)).join(', '))
    setInputError(problems[0] || '')
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const data = await saveTeam(event._id, ids)
      onSaved(data.team)
    } catch (saveError) {
      setError(getErrorMessage(saveError)); setBusy(false)
    }
  }

  const nameFor = (id) => team?.members?.find((m) => m.studentId === id)?.fullName

  return (
    <form className="eval-team-form" onSubmit={submit} noValidate>
      <div className="field eval-id-field">
        <label className="eval-id-label" htmlFor="team-ids">Add a teammate</label>
        <p className="eval-id-help" id="team-ids-help">
          Type their student ID, for example <kbd>61-1005</kbd>, then press <kbd>Enter</kbd> or select <strong>Add</strong>.
          You can paste several IDs separated by commas.
        </p>
        <div className="eval-id-row">
          <input id="team-ids" className={inputError ? 'is-invalid' : undefined} value={draft} disabled={busy || full}
            inputMode="numeric" autoComplete="off" placeholder={full ? 'Your team is full' : '61-1005'}
            aria-describedby="team-ids-help team-ids-error" aria-invalid={Boolean(inputError)}
            onChange={(e) => { setDraft(e.target.value); setInputError('') }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } }} />
          <button type="button" className="btn btn-secondary" disabled={busy || full || !draft.trim()} onClick={add}><Icon name="plus" />Add</button>
        </div>
        <p id="team-ids-error" className="eval-id-error" role="alert">{inputError}</p>
      </div>

      <div className="eval-seats-head">
        <span className="eval-seats-title">Your team</span>
        <span className={fits ? 'eval-seats-count is-ok' : 'eval-seats-count'}>
          {size} of {event.maxTeamSize}{needed > 0 ? ` · add ${needed} more` : fits ? ' · ready to register' : ''}
        </span>
      </div>
      <ul className="eval-seats" aria-label="Team members">
        <li className="eval-seat is-you">
          <span className="eval-avatar" aria-hidden="true">{(user.fullName || 'Y').slice(0, 1)}</span>
          <span className="eval-seat-text"><strong>{user.fullName || 'You'}</strong><small>{user.studentId ? `${user.studentId} · ` : ''}Leader (you)</small></span>
        </li>
        {ids.map((id) => (
          <li className="eval-seat" key={id}>
            <span className="eval-avatar" aria-hidden="true">{(nameFor(id) || '#').slice(0, 1)}</span>
            <span className="eval-seat-text"><strong>{nameFor(id) || id}</strong><small>{nameFor(id) ? id : 'Checked when you register'}</small></span>
            <button type="button" className="eval-seat-remove" aria-label={`Remove ${id}`} disabled={busy} onClick={() => setIds(ids.filter((x) => x !== id))}><Icon name="close" /></button>
          </li>
        ))}
        {Array.from({ length: emptySeats }, (_, i) => (
          <li className="eval-seat is-empty" key={`empty-${i}`} aria-hidden="true">
            <span className="eval-avatar"><Icon name="plus" /></span>
            <span className="eval-seat-text"><strong>Open spot</strong><small>{size + i < event.minTeamSize ? 'Required' : 'Optional'}</small></span>
          </li>
        ))}
      </ul>

      {error && <Notice tone="error" title="The team was not saved">{error}</Notice>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !fits || Boolean(draft.trim())}>{busy ? 'Checking teammates…' : team ? 'Save team' : 'Register team'}</button>
        {onCancel && <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>}
        {draft.trim() && !busy && <span className="eval-id-pending">Add the ID in the box first, or clear it.</span>}
      </div>
    </form>
  )
}

// For a team with no time when everyone is free: ask the course staff for more slots (once a day).
function AskForSlots({ eventId, request, onSent }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (request) {
    return (
      <p className="eval-request-sent"><Icon name="check" />
        Your team asked the course staff for more slots on {dateTimeLabel(request.at)}. You will get a notification when slots that fit everyone are added.
      </p>
    )
  }

  async function send(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await requestMoreSlots(eventId, note.trim())
      await onSent()
    } catch (sendError) {
      setError(getErrorMessage(sendError)); setBusy(false)
    }
  }

  if (!open) {
    return <button type="button" className="btn btn-primary eval-closed-action" onClick={() => setOpen(true)}><Icon name="bell" />Ask the course staff for more slots</button>
  }
  return (
    <form className="eval-request-form" onSubmit={send} noValidate>
      <label htmlFor="slot-request-note">Note to the course staff <span className="muted">(optional)</span></label>
      <textarea id="slot-request-note" rows={3} maxLength={300} value={note} disabled={busy}
        placeholder="For example: we are all free on Monday after 14:00." onChange={(e) => setNote(e.target.value)} />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setOpen(false); setError('') }}>Cancel</button>
      </div>
    </form>
  )
}

function SlotDetail({ slot, team, locked, busy, onBook, onCancel }) {
  const [confirming, setConfirming] = useState(false)
  const leader = team.members.find((m) => same(m, team.leader))
  const leaderName = team.isLeader ? 'you' : leader?.fullName || 'your leader'

  return (
    <>
      <p className="eval-detail-eyebrow">{dayLabel(slot.start)}</p>
      {/* The time and its status side by side; the status wraps below on narrow screens. */}
      <div className="eval-detail-head">
        <h3 className="eval-detail-title">{rangeLabel(slot.start, slot.end)} <span>in {slot.room}</span></h3>
        {slot.status === 'yours' && <p className="eval-detail-state is-yours"><Icon name="check" />Your team is booked here. Everyone was notified.</p>}
        {slot.status === 'free' && <p className="eval-detail-state is-free"><Icon name="users" />All {team.members.length} members are free at this time.</p>}
        {slot.status === 'busy' && <p className="eval-detail-state is-busy"><Icon name="clock" />Not everyone is free at this time.</p>}
        {slot.status === 'taken' && <p className="eval-detail-state is-taken"><Icon name="close" />Another team booked this slot, or it has already started.</p>}
      </div>
      {slot.offered && slot.status !== 'yours' && <p className="eval-offered"><Badge tone="success">Offered by the course staff</Badge></p>}

      {slot.status === 'yours' && <>
        {team.isLeader && !locked && (confirming
          ? <div className="eval-confirm"><span>Cancel this booking? The slot becomes free for other teams.</span>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={onCancel}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button></div>
          : <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirming(true)}>Cancel booking</button>)}
        <div className="eval-idle"><BookedIllustration /><p className="eval-busy-note">Be there on time with the whole team. Every teammate got this date, time and room.</p></div>
      </>}

      {slot.status === 'free' && <>
        {locked ? null : team.isLeader
          ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onBook(slot)}>
            {busy ? 'Booking…' : team.slot ? 'Move our booking here' : 'Book this slot'}
          </button>
          : <p className="muted">Only {leaderName} can book. Let them know this time works.</p>}
        <div className="eval-idle"><AllFreeIllustration members={team.members.length} /><p className="eval-busy-note">No one on the team has a class or another evaluation at this time.</p></div>
      </>}

      {slot.status === 'taken' && <div className="eval-idle"><TakenIllustration /><p className="eval-busy-note">Pick another time from the list. Times with a green dot work for your whole team.</p></div>}

      {slot.status === 'busy' && <>
        {/* One chip per busy teammate; the chips wrap onto more lines when several are busy. */}
        <p className="eval-busy-label">Busy teammate(s)</p>
        <ul className="eval-busy-list" aria-label="Members who are busy">
          {slot.busyMembers.map((name) => (
            <li key={name}><span className="eval-avatar" aria-hidden="true">{name.slice(0, 1)}</span>{name}</li>
          ))}
        </ul>
        <BusyIllustration />
        <p className="eval-busy-note">{slot.busyMembers.length === 1 ? 'They have' : 'They each have'} a class or another evaluation then. Their courses are not shown.</p>
      </>}
    </>
  )
}

export default function StudentEvaluationPage({ id }) {
  const [info, setInfo] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [slotData, setSlotData] = useState(null)
  const [slotError, setSlotError] = useState(null)
  const [editing, setEditing] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [tab, setTab] = useState('')

  const loadEvent = useCallback(() => getEvaluation(id).then((d) => { setInfo(d); setLoadError(null); return d }).catch(setLoadError), [id])
  const loadSlots = useCallback(() => getCommonSlots(id).then((d) => { setSlotData(d); setSlotError(null); return d }).catch(setSlotError), [id])

  useEffect(() => { loadEvent() }, [loadEvent])
  const hasTeam = Boolean(info?.myTeam)
  // After the deadline there is nothing to choose (unless the staff offered times), so the slots are not loaded.
  const showSlots = hasTeam && Boolean(info?.bookingOpen)
  useEffect(() => { if (showSlots) loadSlots() }, [showSlots, loadSlots])

  const shown = useMemo(() => {
    const slots = slotData?.slots || []
    return filter === 'free' ? slots.filter((s) => s.status === 'free' || s.status === 'yours') : slots
  }, [slotData, filter])
  const fallback = shown.find((s) => s.status === 'yours') || shown.find((s) => s.status === 'free') || shown[0]
  const selected = shown.find((s) => same(s, selectedId)) || fallback

  if (loadError) return <div className="page evaluations-page"><ErrorNotice error={loadError} title="This evaluation could not be loaded" onRetry={loadEvent} /></div>
  if (!info) return <div className="page evaluations-page"><Loading label="Loading the evaluation…" /></div>

  const { event, myTeam: team, deadlinePassed } = info
  // Booking is closed after the deadline, except for the times the staff offered after cancelling this team's booking.
  const locked = !info.bookingOpen
  const staffCancel = team && !team.slot ? team.staffCancellation : null
  const offerCount = staffCancel?.offeredSlots?.length || 0
  const refresh = async (keepSelection) => {
    const [, fresh] = await Promise.all([loadEvent(), loadSlots()])
    if (!keepSelection) setSelectedId(fresh?.slots?.find((s) => s.status === 'yours')?._id || '')
  }

  async function book(slot) {
    setBusy(true); setResult(null)
    try {
      const data = await bookSlot(event._id, slot._id)
      setResult({ tone: 'success', text: `${data.message}. Your teammates were notified.` })
      await refresh(false)
    } catch (bookError) {
      setResult({ tone: 'error', text: getErrorMessage(bookError) })
      await refresh(true) // someone may have taken it; show the current states
    } finally { setBusy(false) }
  }

  async function cancel() {
    setBusy(true); setResult(null)
    try {
      const data = await cancelMyBooking(event._id)
      setResult({ tone: 'success', text: `${data.message}. Your teammates were notified.` })
      await refresh(true)
    } catch (cancelError) {
      setResult({ tone: 'error', text: getErrorMessage(cancelError) })
    } finally { setBusy(false) }
  }

  const counts = slotData?.counts || {}
  const leader = team?.members.find((m) => same(m, team.leader))
  // Open on "Book a slot" once there is a team, otherwise on "Your team".
  const activeTab = tab || (team ? 'slots' : 'team')

  return (
    <div className="page evaluations-page">
      <PageHeader backTo="/evaluations" backLabel="Back to evaluations"
        title={`${courseLabel(event)} | ${event.title}`}
        description={team?.slot ? undefined : `${deadlinePassed ? 'Registration closed' : 'Book before'} ${dateTimeLabel(event.registrationDeadline)}`} />

      {staffCancel && (
        <Notice tone="error" title="The course staff cancelled your booking">
          {dayLabel(staffCancel.start)}, {rangeLabel(staffCancel.start, staffCancel.end)} in {staffCancel.room} was cancelled on {dateTimeLabel(staffCancel.at)}.
          {staffCancel.replacementTimes ? <>
            <p style={{ whiteSpace: 'pre-line' }}>{staffCancel.replacementTimes}</p>
            <p>Contact your evaluator and tell them which of these times work for you. Their contact details are in your cancellation notification.</p>
          </> : <> {' '}Reason: “{staffCancel.reason}”.
          {' '}{offerCount === 0 ? 'Contact the course staff to arrange a new time.' : <>
            The staff offered {offerCount === 1 ? 'one time' : `${offerCount} times`} when everyone in your team is free{deadlinePassed ? '. Registration has closed, so only these can be booked' : ', marked below'}.
            {' '}{team.isLeader ? 'Choose one below.' : `${leader?.fullName || 'Your leader'} needs to book one.`}</>}</>}
        </Notice>
      )}

      {locked && !staffCancel && <Notice title="Registration is closed">Bookings can no longer be changed here. Contact the course staff if you need a different time.</Notice>}

      {team?.slot && (
        <section className="eval-booked-banner" aria-label="Your booking">
          <Icon name="calendar" />
          <div><p>Your evaluation</p><strong>{dayLabel(team.slot.start)} · {rangeLabel(team.slot.start, team.slot.end)} · {team.slot.room}</strong></div>
        </section>
      )}

      <div className="eval-tabs" role="tablist" aria-label="Evaluation sections">
        <button type="button" role="tab" id="eval-tab-team" aria-controls="eval-panel-team"
          aria-selected={activeTab === 'team'} onClick={() => setTab('team')}>
          <Icon name="users" />Your team
        </button>
        <button type="button" role="tab" id="eval-tab-slots" aria-controls="eval-panel-slots"
          aria-selected={activeTab === 'slots'} onClick={() => setTab('slots')}>
          <Icon name="calendar" />Book a slot
        </button>
      </div>

      {activeTab === 'team' ? (
        <section className="panel" role="tabpanel" id="eval-panel-team" aria-labelledby="eval-tab-team">
          <div className="panel-body">
            {(!team || editing) && !deadlinePassed
              ? <TeamForm event={event} me={info.me} team={editing ? team : null} onCancel={editing ? () => setEditing(false) : null}
                onSaved={() => { if (!team) setTab('slots'); setEditing(false); setResult(null); refresh(true) }} />
              : team
                ? <>
                  <ul className="eval-members">
                    {team.members.map((m) => (
                      <li key={m._id}><span className="eval-avatar" aria-hidden="true">{(m.fullName || '?').slice(0, 1)}</span>
                        <span><span className="eval-member-name"><strong>{m.fullName}</strong>{same(m, team.leader) && <Badge tone="success">Leader</Badge>}</span><small>{[m.studentId, m.email].filter(Boolean).join(' · ')}</small></span></li>
                    ))}
                  </ul>
                  {team.isLeader && !team.slot && !deadlinePassed && (
                    <div className="eval-team-actions">
                      <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}><Icon name="users" />Edit team</button>
                    </div>
                  )}
                </>
                : (
                  <div className="eval-closed-state">
                    <ClosedIllustration />
                    <strong>You did not register a team before the deadline</strong>
                    <p>Registration closed {dateTimeLabel(event.registrationDeadline)}. Contact the course staff if you still need an evaluation time.</p>
                  </div>
                )}
            {team?.isLeader && team.slot && !locked && <p className="field-hint eval-hint">To change members, cancel the booking first.</p>}
          </div>
        </section>
      ) : (
        <section className="eval-section" role="tabpanel" id="eval-panel-slots" aria-labelledby="eval-tab-slots">
          {team && !locked && (
            <header className="eval-section-header">
              <div>
                {deadlinePassed && <p className="muted">Only the times the course staff offered your team.</p>}
                <SlotLegend statuses={STUDENT_STATUSES} counts={counts} />
              </div>
              <div className="segmented" role="group" aria-label="Show slots">
                <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All slots</button>
                <button type="button" aria-pressed={filter === 'free'} onClick={() => setFilter('free')}>Free for everyone</button>
              </div>
            </header>
          )}

          {result && <Notice tone={result.tone}>{result.text}</Notice>}
          {team && slotData && !counts.free && !counts.yours && !locked && filter !== 'free' && (
            <Notice title="No time works for the whole team">
              Every remaining slot clashes with someone’s class or is taken.
              {!deadlinePassed && <AskForSlots eventId={event._id} request={team.slotRequest} onSent={loadEvent} />}
            </Notice>
          )}

          {locked ? (
            <div className="eval-closed-state">
              <ClosedIllustration />
              <strong>Booking is closed</strong>
              <p>Registration closed {dateTimeLabel(event.registrationDeadline)}, so slots are no longer shown.
                {team?.slot ? ' Your team’s booking stays as it is.' : ' Contact the course staff if you still need an evaluation time.'}</p>
            </div>
          ) : !team ? (
            <div className="eval-closed-state">
              <TeamUpIllustration />
              <strong>Register your team first</strong>
              <p>Add your teammates and we will show the times when all of you are free.</p>
              <button type="button" className="btn btn-primary eval-closed-action" onClick={() => setTab('team')}><Icon name="users" />Register your team</button>
            </div>
          )
            : slotError ? <ErrorNotice error={slotError} title="The slots could not be loaded" onRetry={loadSlots} />
            : !slotData ? <Loading label="Checking everyone’s schedule…" />
            : shown.length === 0 && filter === 'free' ? (
              <div className="eval-closed-state">
                <NoMatchIllustration />
                <strong>No time works for the whole team</strong>
                <p>Every slot clashes with someone’s class or another evaluation, or another team took it.{deadlinePassed ? '' : ' You can ask the course staff to add more slots.'}</p>
                {!deadlinePassed && <AskForSlots eventId={event._id} request={team.slotRequest} onSent={loadEvent} />}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilter('all')}>Show all slots to see why</button>
              </div>
            )
            : shown.length === 0 ? <EmptyState title="No slots to show">The course staff have not added any slots.</EmptyState>
            : (
              <SlotRail slots={shown} selectedId={selected?._id} onSelect={setSelectedId} statuses={STUDENT_STATUSES} label="Evaluation slots">
                {selected && <SlotDetail key={selected._id} slot={selected} team={team} locked={locked} busy={busy} onBook={book} onCancel={cancel} />}
              </SlotRail>
            )}
        </section>
      )}
    </div>
  )
}
