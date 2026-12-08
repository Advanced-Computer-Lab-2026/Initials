import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { getErrorMessage } from '../../utils/feedback'
import { courseLabel, dateTimeLabel, dayLabel, rangeLabel } from './cairoFormat'
import { bookSlot, cancelMyBooking, getCommonSlots, getEvaluation, saveTeam } from './evaluationApi'
import SlotRail, { STUDENT_STATUSES, SlotLegend } from './SlotRail'
import './Evaluations.css'

const same = (a, b) => String(a?._id ?? a) === String(b?._id ?? b)

function TeamForm({ event, team, onSaved, onCancel }) {
  const { user } = useAuth()
  const [ids, setIds] = useState(() => (team?.members || []).filter((m) => !same(m, user._id)).map((m) => m.studentId).filter(Boolean))
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const size = ids.length + 1
  const fits = size >= event.minTeamSize && size <= event.maxTeamSize

  const add = () => {
    const added = draft.split(/[\s,]+/).map((id) => id.trim()).filter((id) => id && id !== user.studentId)
    if (added.length) setIds((current) => [...new Set([...current, ...added])])
    setDraft('')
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

  return (
    <form className="eval-team-form" onSubmit={submit} noValidate>
      <div className="field">
        <label className="field-label" htmlFor="team-ids">Teammates’ student IDs</label>
        <div className="eval-chip-input">
          <span className="eval-chip is-fixed">You{user.studentId ? ` · ${user.studentId}` : ''}</span>
          {ids.map((id) => (
            <span className="eval-chip" key={id}>{id}
              <button type="button" aria-label={`Remove ${id}`} disabled={busy} onClick={() => setIds(ids.filter((x) => x !== id))}><Icon name="close" /></button>
            </span>
          ))}
          <input id="team-ids" value={draft} disabled={busy || size >= event.maxTeamSize} placeholder={size >= event.maxTeamSize ? 'Team is full' : 'e.g. 61-1005, then Enter'}
            onChange={(e) => setDraft(e.target.value)} onBlur={add}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } else if (e.key === 'Backspace' && !draft && ids.length) setIds(ids.slice(0, -1)) }} />
        </div>
        <p className={fits ? 'field-hint' : 'field-error'}>{size} {size === 1 ? 'member' : 'members'} including you. Teams need {event.minTeamSize}–{event.maxTeamSize}.</p>
      </div>
      {error && <Notice tone="error" title="The team was not saved">{error}</Notice>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !fits}>{busy ? 'Checking teammates…' : team ? 'Save team' : 'Register team'}</button>
        {onCancel && <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>}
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
      <h3 className="eval-detail-title">{rangeLabel(slot.start, slot.end)} <span>in {slot.room}</span></h3>
      {slot.offered && slot.status !== 'yours' && <p className="eval-offered"><Badge tone="success">Offered by the course staff</Badge></p>}

      {slot.status === 'yours' && <>
        <p className="eval-detail-state is-yours"><Icon name="check" />Your team is booked here. Everyone was notified.</p>
        {team.isLeader && !locked && (confirming
          ? <div className="eval-confirm"><span>Cancel this booking? The slot becomes free for other teams.</span>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={onCancel}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button></div>
          : <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirming(true)}>Cancel booking</button>)}
      </>}

      {slot.status === 'free' && <>
        <p className="eval-detail-state is-free"><Icon name="users" />All {team.members.length} members are free at this time.</p>
        {locked ? null : team.isLeader
          ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onBook(slot)}>
            {busy ? 'Booking…' : team.slot ? 'Move our booking here' : 'Book this slot'}
          </button>
          : <p className="muted">Only {leaderName} can book. Let them know this time works.</p>}
      </>}

      {slot.status === 'busy' && <>
        <p className="eval-detail-state is-busy"><Icon name="clock" />Not everyone is free at this time.</p>
        <ul className="eval-busy-list" aria-label="Members who are busy">
          {slot.busyMembers.map((name) => <li key={name}>{name}</li>)}
        </ul>
        <p className="muted">They have a class or another evaluation then. Their courses are not shown.</p>
      </>}

      {slot.status === 'taken' && <p className="eval-detail-state is-taken"><Icon name="close" />Another team booked this slot, or it has already started.</p>}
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
      setResult({ tone: 'success', text: `${data.message}: ${dayLabel(slot.start)}, ${rangeLabel(slot.start, slot.end)} in ${slot.room}. Your teammates were notified.` })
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

  return (
    <div className="page evaluations-page">
      <PageHeader backTo="/evaluations" backLabel="Back to evaluations"
        title={`${courseLabel(event)} · ${event.title}`}
        description={`${event.slotMinutes}-minute slots · Teams of ${event.minTeamSize}–${event.maxTeamSize} · ${deadlinePassed ? 'Registration closed' : 'Book before'} ${dateTimeLabel(event.registrationDeadline)}`} />

      {staffCancel && (
        <Notice tone="error" title="The course staff cancelled your booking">
          {dayLabel(staffCancel.start)}, {rangeLabel(staffCancel.start, staffCancel.end)} in {staffCancel.room} was cancelled on {dateTimeLabel(staffCancel.at)}.
          {' '}Reason: “{staffCancel.reason}”.
          {' '}{offerCount === 0 ? 'Contact the course staff to arrange a new time.' : <>
            The staff offered {offerCount === 1 ? 'one time' : `${offerCount} times`} when everyone in your team is free{deadlinePassed ? '. Registration has closed, so only these can be booked' : ', marked below'}.
            {' '}{team.isLeader ? 'Choose one below.' : `${leader?.fullName || 'Your leader'} needs to book one.`}</>}
        </Notice>
      )}

      {locked && !staffCancel && <Notice title="Registration is closed">Bookings can no longer be changed here. Contact the course staff if you need a different time.</Notice>}

      {team?.slot && (
        <section className="eval-booked-banner" aria-label="Your booking">
          <Icon name="calendar" />
          <div><p>Your evaluation</p><strong>{dayLabel(team.slot.start)} · {rangeLabel(team.slot.start, team.slot.end)} · {team.slot.room}</strong></div>
        </section>
      )}

      <ol className="eval-steps">
        <li className={team ? 'is-done' : 'is-current'}>
          <section className="panel">
            <header className="panel-header">
              <div><h2>1 · Your team</h2><p>{team ? (team.isLeader ? 'You are the leader. Only you can book or move the slot.' : `${leader?.fullName || 'Your leader'} registered this team and books the slot.`) : 'Add your teammates by student ID. You become the team leader.'}</p></div>
              {team && team.isLeader && !team.slot && !deadlinePassed && !editing && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>Edit team</button>}
            </header>
            <div className="panel-body">
              {(!team || editing) && !deadlinePassed
                ? <TeamForm event={event} team={editing ? team : null} onCancel={editing ? () => setEditing(false) : null}
                  onSaved={() => { setEditing(false); setResult(null); refresh(true) }} />
                : team
                  ? <ul className="eval-members">
                    {team.members.map((m) => (
                      <li key={m._id}><span className="eval-avatar" aria-hidden="true">{(m.fullName || '?').slice(0, 1)}</span>
                        <span><span className="eval-member-name"><strong>{m.fullName}</strong>{same(m, team.leader) && <Badge tone="success">Leader</Badge>}</span><small>{[m.studentId, m.email].filter(Boolean).join(' · ')}</small></span></li>
                    ))}
                  </ul>
                  : <p className="muted">You did not register a team before the deadline.</p>}
              {team?.isLeader && team.slot && !locked && <p className="field-hint eval-hint">To change members, cancel the booking first.</p>}
            </div>
          </section>
        </li>

        <li className={!team ? 'is-locked' : team.slot ? 'is-done' : 'is-current'}>
          <section className="eval-section">
            <header className="eval-section-header">
              <div><h2>2 · Choose a time</h2>{deadlinePassed && !locked && <p className="muted">Only the times the course staff offered your team.</p>}{locked ? <p className="muted">Registration closed {dateTimeLabel(event.registrationDeadline)}. Slots are no longer shown.</p>
                : team ? <SlotLegend statuses={STUDENT_STATUSES} counts={counts} /> : <p className="muted">Register your team to see when everyone is free.</p>}</div>
              {team && !locked && <div className="segmented" role="group" aria-label="Show slots">
                <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All slots</button>
                <button type="button" aria-pressed={filter === 'free'} onClick={() => setFilter('free')}>Free for everyone</button>
              </div>}
            </header>

            {result && <Notice tone={result.tone}>{result.text}</Notice>}
            {team && slotData && !counts.free && !counts.yours && !locked && (
              <Notice title="No time works for the whole team">Every remaining slot clashes with someone’s class or is taken. Ask the course staff to add more slots.</Notice>
            )}

            {!team || locked ? null
              : slotError ? <ErrorNotice error={slotError} title="The slots could not be loaded" onRetry={loadSlots} />
              : !slotData ? <Loading label="Checking everyone’s schedule…" />
              : shown.length === 0 ? <EmptyState title="No slots to show">{filter === 'free' ? 'Show all slots to see why.' : 'The course staff have not added any slots.'}</EmptyState>
              : (
                <SlotRail slots={shown} selectedId={selected?._id} onSelect={setSelectedId} statuses={STUDENT_STATUSES} label="Evaluation slots">
                  {selected && <SlotDetail key={selected._id} slot={selected} team={team} locked={locked} busy={busy} onBook={book} onCancel={cancel} />}
                </SlotRail>
              )}
          </section>
        </li>
      </ol>
    </div>
  )
}
