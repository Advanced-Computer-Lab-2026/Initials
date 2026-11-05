import { useCallback, useEffect, useState } from 'react'
import { getMySlotChangeRequests, withdrawSlotChangeRequest } from '../api/slotChangeRequests'
import { Badge, EmptyState, ErrorNotice, PageHeader } from '../components/ui'

function formatSlot(slot) {
  if (!slot) return 'Slot details unavailable'
  return `${slot.type} ${slot.groupNumber} · ${slot.day}, ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}`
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

export default function SlotChangeRequests() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [withdrawingId, setWithdrawingId] = useState(null)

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

  async function handleWithdraw(request) {
    const course = request.courseOffering?.course
    const courseName = course ? `${course.courseCode} — ${course.name}` : 'this course'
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

  return (
    <>
      <PageHeader
        title="Slot-change requests"
        description="Review your requests and withdraw one while it is still pending."
      />

      {actionError && <div className="mb-4"><ErrorNotice error={actionError} /></div>}
      {loadError ? (
        <ErrorNotice error={loadError} onRetry={loadRequests} />
      ) : loading ? (
        <div className="state" role="status" aria-busy="true"><span className="spinner" aria-hidden="true" />Loading your requests</div>
      ) : requests.length === 0 ? (
        <EmptyState title="No slot-change requests yet">
          Requests you submit for a course slot will appear here with their status.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => {
            const course = request.courseOffering?.course
            return (
              <article key={request._id} className="panel">
                <div className="panel-body space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold">{course ? `${course.courseCode} · ${course.name}` : 'Course slot request'}</h2>
                      <p className="mt-1 text-sm text-muted">
                        {request.componentType ? `${request.componentType[0].toUpperCase()}${request.componentType.slice(1)} · ` : ''}
                        {request.term?.name || 'Academic term'} · Submitted {formatDate(request.createdAt)}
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
                        {withdrawingId === request._id ? 'Withdrawing…' : 'Withdraw request'}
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
