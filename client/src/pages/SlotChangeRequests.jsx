import { useCallback, useEffect, useMemo, useState } from 'react'
import { createSlotChangeRequest, getMySlotChangeRequests, withdrawSlotChangeRequest } from '../api/slotChangeRequests'
import { Badge, EmptyState, ErrorNotice, Notice, PageHeader } from '../components/ui'
import { useApiQuery } from '../features/schedule/hooks/useApiQuery'
import { useScheduleSession } from '../features/schedule/ScheduleSessionContext'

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
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function termLabel(term) {
  return term?.name || [term?.season, term?.academicYear].filter(Boolean).join(' ') || 'Academic term'
}

export default function SlotChangeRequests() {
  const { studentId, termId, term } = useScheduleSession()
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
    if (!selectedSession?.courseOfferingId) {
      setActionError('The selected schedule slot is missing its course offering. Refresh the page and try again.')
      return
    }

    setSaving(true)
    setActionError(null)
    try {
      const data = await createSlotChangeRequest({
        termId,
        courseOfferingId: selectedSession.courseOfferingId,
        componentType: selectedSession.type.toLowerCase(),
        currentSlotId: selectedSession.id,
        preferenceNote: preferenceNote.trim(),
      })
      setRequests((current) => [data.request, ...current.filter((item) => item._id !== data.request._id)])
      setPreferenceNote('')
    } catch (error) {
      setActionError(error.response?.data?.message || 'The slot-change request could not be submitted.')
    } finally {
      setSaving(false)
    }
  }

  async function handleWithdraw(request) {
    const course = request.courseOffering?.course
    const courseName = course ? `${course.courseCode} - ${course.name}` : 'this course'
    if (!window.confirm(`Withdraw your pending slot-change request for ${courseName}?`)) return

    setWithdrawingId(request._id)
    setActionError(null)
    try {
      await withdrawSlotChangeRequest(request._id)
      setRequests((current) => current.map((item) => item._id === request._id ? { ...item, status: 'Withdrawn' } : item))
    } catch (error) {
      setActionError(error.response?.data?.message || 'The request could not be withdrawn. Refresh and try again.')
      if (error.response?.status === 409) loadRequests()
    } finally {
      setWithdrawingId(null)
    }
  }

  if (!studentId || !termId) {
    return <EmptyState title="No academic term selected">Choose a term above to view your schedule and slot-change requests.</EmptyState>
  }

  const deadline = schedule?.term?.advisingDeadline
  const deadlinePassed = deadline && new Date(deadline).getTime() <= Date.now()
  const scheduleReady = schedule?.status === 'Ready for Student Review'

  return (
    <>
      <PageHeader
        title="Slot-change requests"
        description="Request a change to one assigned slot, then review your request status and your advisor's response."
      />

      {actionError && <div className="mb-4"><ErrorNotice error={actionError} /></div>}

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
                onChange={(event) => setSelectedSessionId(event.target.value)}
                required
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.courseCode} - {session.type} {session.groupNumber}, {session.day} {session.startTime}-{session.endTime}
                  </option>
                ))}
              </select>
              <p className="field-hint">Choose the lecture, tutorial or lab slot you want your advisor to review. Your current schedule will not change when you submit.</p>
            </div>

            <div className="field">
              <label htmlFor="slot-change-note" className="field-label">Preference note (optional)</label>
              <textarea
                id="slot-change-note"
                className="block"
                rows="3"
                maxLength={500}
                value={preferenceNote}
                onChange={(event) => setPreferenceNote(event.target.value)}
                placeholder="For example, a preferred group or day"
              />
              <p className="field-hint">{preferenceNote.length}/500 characters</p>
            </div>

            <div className="flex justify-end">
              <button type="submit" className="btn btn-primary" disabled={saving || sessions.length === 0}>
                {saving ? 'Submitting...' : 'Submit request'}
              </button>
            </div>
          </form>
        </section>
      )}

      <h2 className="mb-3 text-lg font-semibold">Your requests</h2>
      {loadError ? (
        <ErrorNotice error={loadError} onRetry={loadRequests} />
      ) : loading ? (
        <div className="state" role="status" aria-busy="true"><span className="spinner" aria-hidden="true" />Loading your requests</div>
      ) : requests.length === 0 ? (
        <EmptyState title="No slot-change requests yet">Requests you submit for a course slot will appear here with their status.</EmptyState>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => {
            const course = request.courseOffering?.course
            return (
              <article key={request._id} className="panel">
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
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleWithdraw(request)}
                        disabled={withdrawingId === request._id}
                      >
                        {withdrawingId === request._id ? 'Withdrawing...' : 'Withdraw request'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
