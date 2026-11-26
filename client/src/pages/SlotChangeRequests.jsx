import PaginatedList from '../components/PaginatedList'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createSlotChangeRequest, getMySlotChangeRequests, withdrawSlotChangeRequest } from '../api/slotChangeRequests'
import { Badge, EmptyState, ErrorNotice, Notice, PageHeader } from '../components/ui'
import { useApiQuery } from '../features/schedule/hooks/useApiQuery'
import { useScheduleSession } from '../features/schedule/ScheduleSessionContext'
import Icon from '../components/Icon'
import './StudentAdvising.css'

function formatSlot(slot) {
  if (!slot) return 'Slot details unavailable'
  return `${slot.type} ${slot.groupNumber} - ${slot.day}, ${slot.startTime}-${slot.endTime}${slot.room ? ` - ${slot.room}` : ''}`
}

function statusTone(status) {
  if (status === 'Approved') return 'success'
  if (status === 'Rejected') return 'danger'
  if (status === 'Pending') return 'warning'
  return 'neutral'
}

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date) : 'Date unavailable'
}

function termLabel(term) {
  return term?.name || [term?.season, term?.academicYear].filter(Boolean).join(' ') || 'Academic term'
}

export default function SlotChangeRequests() {
  const { studentId, terms, termsLoading, lookupError } = useScheduleSession()
  const term = terms.find(item => item.isCurrent)
  const termId = term?.id
  const schedulePath = studentId && termId ? `/students/${studentId}/schedule?termId=${termId}` : null
  const scheduleQuery = useApiQuery(schedulePath)
  const schedule = scheduleQuery.data?.schedule
  const sessions = schedule?.sessions || []
  const [requests, setRequests] = useState([])
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [preferenceNote, setPreferenceNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [withdrawingId, setWithdrawingId] = useState(null)
  const [tab, setTab] = useState('request')
  const [feedback, setFeedback] = useState(null)
  const [confirmWithdrawId, setConfirmWithdrawId] = useState(null)

  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  )

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getMySlotChangeRequests()
      setRequests(data.requests || [])
    } catch (error) {
      setLoadError(error.response?.data?.message || 'Your slot-change requests could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadRequests() }, [loadRequests])

  useEffect(() => {
    if (!sessions.length) {
      setSelectedSessionId('')
      return
    }
    if (!sessions.some((session) => session.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0].id)
    }
  }, [sessions, selectedSessionId])

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    if (!selectedSession?.courseOfferingId) {
      setActionError('The selected schedule slot is missing its course offering. Refresh the page and try again.')
      return
    }

    setSaving(true)
    setActionError(null)
    setFeedback(null)
    try {
      await createSlotChangeRequest({
        termId,
        courseOfferingId: selectedSession.courseOfferingId,
        componentType: selectedSession.type.toLowerCase(),
        currentSlotId: selectedSession.id,
        preferenceNote: preferenceNote.trim(),
      })
      await loadRequests()
      setPreferenceNote('')
      setFeedback('Your request was sent to your advisor. Your schedule stays unchanged until a replacement is approved.')
      setTab('history')
    } catch (error) {
      setActionError(error.response?.data?.message || 'The slot-change request could not be submitted.')
    } finally {
      setSaving(false)
    }
  }

  async function handleWithdraw(request) {
    setWithdrawingId(request._id)
    setActionError(null)
    setFeedback(null)
    try {
      await withdrawSlotChangeRequest(request._id)
      setRequests((current) => current.map((item) => item._id === request._id ? { ...item, status: 'Withdrawn' } : item))
      setFeedback('Request withdrawn. Your current schedule has not changed.')
      setConfirmWithdrawId(null)
    } catch (error) {
      setActionError(error.response?.data?.message || 'The request could not be withdrawn. Refresh and try again.')
      if (error.response?.status === 409) loadRequests()
    } finally {
      setWithdrawingId(null)
    }
  }

  const deadline = schedule?.term?.advisingDeadline
  const deadlinePassed = deadline && new Date(deadline).getTime() <= Date.now()
  const scheduleReady = schedule?.status === 'Ready for Student Review'
  function changeTab(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'request' : event.key === 'End' ? 'history' : tab === 'request' ? 'history' : 'request'
    setTab(next); setActionError(null); setFeedback(null)
    document.getElementById(next === 'request' ? 'slot-request-tab' : 'slot-history-tab')?.focus()
  }

  return (
    <div className="student-slot-changes">
      <PageHeader
        title="Slot-change requests"
        actions={term && <span className="student-current-term"><Icon name="calendar" />{termLabel(term)}<Badge tone="success">Current term</Badge></span>}
      />
      <div className="student-advising-tabs" role="tablist" aria-label="Slot-change requests">
        <button id="slot-request-tab" type="button" role="tab" aria-selected={tab === 'request'} aria-controls="slot-request-panel" tabIndex={tab === 'request' ? 0 : -1} onClick={() => { setTab('request'); setActionError(null); setFeedback(null) }} onKeyDown={changeTab}><Icon name="plus" />Request</button>
        <button id="slot-history-tab" type="button" role="tab" aria-selected={tab === 'history'} aria-controls="slot-history-panel" tabIndex={tab === 'history' ? 0 : -1} onClick={() => { setTab('history'); setActionError(null); setFeedback(null) }} onKeyDown={changeTab}><Icon name="records" />My requests{!loading && !loadError && <span>{requests.length}</span>}</button>
      </div>
      <div id="slot-request-panel" role="tabpanel" aria-labelledby="slot-request-tab" hidden={tab !== 'request'} tabIndex={0}>
      {termsLoading && <div className="state" role="status">Loading the current term…</div>}
      {!termsLoading && lookupError && <ErrorNotice title="Current term unavailable" error={lookupError} onRetry={() => window.location.reload()} />}
      {!termsLoading && !lookupError && !termId && <EmptyState title="No current term available">A coordinator needs to set the current academic term before you can request a slot change.</EmptyState>}
      {scheduleQuery.loading && <div className="state" role="status" aria-busy="true"><span className="spinner" aria-hidden="true" />Loading your review schedule</div>}
      {scheduleQuery.error?.status === 404 && (
        <div className="mb-4">
          <Notice title="No review-ready schedule for this term">
            You can request a slot change after your advisor marks a completed schedule Ready for Student Review.
          </Notice>
        </div>
      )}
      {scheduleQuery.error && scheduleQuery.error.status !== 404 && <div className="mb-4"><ErrorNotice error={scheduleQuery.error} onRetry={scheduleQuery.reload} /></div>}

      {schedule && !scheduleReady && (
        <div className="mb-4">
          <Notice title="Requests are not open for this schedule">
            Slot-change requests are available only while the schedule is Ready for Student Review. Current status: {schedule.status}.
          </Notice>
        </div>
      )}
      {schedule && scheduleReady && deadlinePassed && (
        <div className="mb-4"><Notice title="The advising deadline has passed">New slot-change requests are closed for this term.</Notice></div>
      )}

      {schedule && scheduleReady && !deadlinePassed && (
        <section className="panel mb-6" aria-labelledby="new-request-title">
          <div className="panel-header"><h2 id="new-request-title">Request a slot change</h2></div>
          <form className="panel-body space-y-4" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="slot-change-session" className="field-label">Assigned course slot</label>
              <select
                id="slot-change-session"
                className="block"
                value={selectedSessionId}
                onChange={(event) => { setSelectedSessionId(event.target.value); setActionError(null) }}
                required
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.courseCode}{session.courseName ? ` · ${session.courseName}` : ''} - {session.type} {session.groupNumber}, {session.day} {session.startTime}-{session.endTime}{session.room ? ` · ${session.room}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="slot-change-note" className="field-label">Preference note (optional)</label>
              <textarea
                id="slot-change-note"
                className="block"
                rows="3"
                style={{ resize: 'none' }}
                maxLength={500}
                value={preferenceNote}
                onChange={(event) => { setPreferenceNote(event.target.value); setActionError(null) }}
                placeholder="For example, a preferred group or day"
              />
              <p className="field-hint">{preferenceNote.length}/500 characters</p>
            </div>

            {actionError && tab === 'request' && <ErrorNotice title="Request could not be submitted" error={actionError} />}
            {!sessions.length && <Notice title="No assigned slots available">Ask your advisor to complete your schedule before requesting a slot change.</Notice>}
            <div className="slot-submit-row"><p><Icon name="info" />Your schedule changes only after approval.</p>
              <button type="submit" className="btn btn-primary" disabled={saving || sessions.length === 0}>
                {saving ? 'Submitting...' : 'Submit request'}
              </button>
            </div>
          </form>
        </section>
      )}
      </div>
      <div id="slot-history-panel" role="tabpanel" aria-labelledby="slot-history-tab" hidden={tab !== 'history'} tabIndex={0}>
      {feedback && <Notice tone="success" title="Request updated">{feedback}</Notice>}
      {actionError && tab === 'history' && <ErrorNotice title="Request could not be withdrawn" error={actionError} />}
      {loadError ? (
        <ErrorNotice error={loadError} onRetry={loadRequests} />
      ) : loading ? (
        <div className="state" role="status" aria-busy="true"><span className="spinner" aria-hidden="true" />Loading your requests</div>
      ) : requests.length === 0 ? (
        <EmptyState title="No slot-change requests yet" action={<button type="button" className="btn btn-primary" onClick={() => { setTab('request'); document.getElementById('slot-request-tab')?.focus() }}>Make a request</button>}>Your submitted requests and advisor responses will appear here.</EmptyState>
      ) : (
        <div className="space-y-4">
          <PaginatedList>{requests.map((request) => {
            const course = request.courseOffering?.course
            return (
              <article key={request._id} className="panel slot-history-item">
                <div className="panel-body space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold">{course ? `${course.courseCode} - ${course.name}` : 'Course slot request'}</h3>
                      <p className="mt-1 text-sm text-muted">
                        {request.componentType ? `${request.componentType[0].toUpperCase()}${request.componentType.slice(1)} - ` : ''}
                        {termLabel(request.term)} - Submitted {formatDate(request.createdAt)}
                      </p>
                    </div>
                    <Badge tone={statusTone(request.status)}>{request.status}</Badge>
                  </div>

                  <dl className="detail-grid">
                    <div><dt>Current slot</dt><dd>{formatSlot(request.currentSlot)}</dd></div>
                    {request.status === 'Approved' && request.replacementSlot && (
                      <div><dt>Approved replacement</dt><dd>{formatSlot(request.replacementSlot)}</dd></div>
                    )}
                    {request.preferenceNote && <div><dt>Your preference</dt><dd>{request.preferenceNote}</dd></div>}
                    {request.responseNote && <div><dt>Advisor response</dt><dd>{request.responseNote}</dd></div>}
                  </dl>

                  {request.status === 'Pending' && (
                    <div className="flex justify-end">
                      {confirmWithdrawId === request._id ? <div className="slot-withdraw-confirm"><p>Withdraw this request? Your schedule will stay the same.</p><div><button type="button" className="btn btn-secondary btn-sm" disabled={!!withdrawingId} onClick={() => setConfirmWithdrawId(null)}>Keep request</button><button type="button" className="btn btn-danger btn-sm" disabled={!!withdrawingId} onClick={() => handleWithdraw(request)}>{withdrawingId === request._id ? 'Withdrawing…' : 'Confirm withdrawal'}</button></div></div> :
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setConfirmWithdrawId(request._id)}
                        disabled={!!withdrawingId}
                      >
                        {withdrawingId === request._id ? 'Withdrawing...' : 'Withdraw request'}
                      </button>}
                    </div>
                  )}
                </div>
              </article>
            )
          })}</PaginatedList>
        </div>
      )}
      </div>
    </div>
  )
}
