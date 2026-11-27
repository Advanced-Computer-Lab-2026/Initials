import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import PaginatedList from '../../components/PaginatedList'
import { readScheduleResponse, readableError } from './selectionFeedback'
import './ScheduleReview.css'

const sessionLabel = slot => slot ? `${slot.type} · ${slot.day} ${slot.startTime}–${slot.endTime} · group ${slot.groupNumber}` : 'Session unavailable'

function SessionDetails({ slot }) {
  if (!slot) return <span>Session unavailable</span>
  return <div className="request-session">
    <span className="request-session-kind">{slot.type} · group {slot.groupNumber}</span>
    <span>{slot.day}, {slot.startTime}–{slot.endTime}{slot.room && <> · {slot.room}</>}</span>
  </div>
}

export default function StaffSlotRequests({ studentId, termId, version, status, onChanged }) {
  const [requests, setRequests] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [alternatives, setAlternatives] = useState([])
  const [replacement, setReplacement] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const base = `${API_BASE_URL}/advising-drafts/${studentId}/slot-requests`
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setRequests(null); setSelectedId(''); setError('')
      try {
        const response = await fetch(`${base}?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load session-change requests.')
        if (!controller.signal.aborted) setRequests(body.requests)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [base, termId, version, reload])
  useEffect(() => {
    if (!selectedId) return
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setLoadingOptions(true); setAlternatives([]); setReplacement(''); setError('')
      try {
        const response = await fetch(`${base}/${selectedId}/options?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load replacement sessions.')
        if (controller.signal.aborted) return
        setAlternatives(body.alternatives)
        const requested = body.alternatives.find(slot => slot.requested && !slot.conflict && slot.remainingCapacity > 0)
        setReplacement(requested?.id || '')
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
      finally { if (!controller.signal.aborted) setLoadingOptions(false) }
    }
    load()
    return () => controller.abort()
  }, [base, selectedId, termId])
  async function decide(decision) {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${base}/${selectedId}/decision`, {
        method: 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ termId, decision, responseNote: note.trim(), ...(decision === 'approve' ? { replacementSlotId: replacement } : {}) }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not decide this request.')
      setMessage(body.message); setSelectedId(''); setNote('')
      setReload(value => value + 1)
      onChanged(body.schedule)
    } catch (err) { setError(readableError(err)) }
    finally { setBusy(false) }
  }
  const chosen = alternatives.find(slot => slot.id === replacement)
  const pendingRequests = (requests || []).filter(request => request.status === 'Pending')
  const pastRequests = (requests || []).filter(request => request.status !== 'Pending')
  const pending = pendingRequests.length
  function requestCard(request) {
      const requestedId = request.replacementSlot?._id || request.replacementSlot?.id
      const approvedId = request.approvedSlot?._id || request.approvedSlot?.id
      const sameReplacement = requestedId && approvedId && String(requestedId) === String(approvedId)
      return <article className="slot-request-card" key={request._id}>
      <div className="request-card-heading"><h4 className="request-course-title">{request.courseOffering?.course?.courseCode || 'Course session'}</h4><Badge tone={request.status === 'Approved' ? 'success' : request.status === 'Pending' ? 'warning' : request.status === 'Rejected' ? 'danger' : 'neutral'}>{request.status}</Badge></div>
      <dl className="request-session-grid" style={{ '--request-columns': request.approvedSlot && !sameReplacement ? 3 : 2 }}><div><dt>Original session</dt><dd><SessionDetails slot={request.originalSlot} /></dd></div><div><dt>{sameReplacement ? 'Requested & approved' : 'Requested session'}</dt><dd>{request.replacementSlot ? <SessionDetails slot={request.replacementSlot} /> : 'Advisor to choose'}</dd></div>{request.approvedSlot && !sameReplacement && <div><dt>Approved session</dt><dd><SessionDetails slot={request.approvedSlot} /></dd></div>}</dl>
      {(request.preferenceNote || request.responseNote) && <div className="request-notes">
        {request.preferenceNote && <p className="request-note"><span>Student preference</span>{request.preferenceNote}</p>}
        {request.responseNote && <p className="request-note"><span>Response</span>{request.responseNote}</p>}
      </div>}
      {request.status === 'Pending' && status === 'Ready for Student Review' && selectedId !== request._id && <button type="button" className="btn btn-secondary btn-sm request-open-action" disabled={busy} onClick={() => { setSelectedId(request._id); setNote(''); setMessage('') }}>Review request</button>}
      {selectedId === request._id && status === 'Ready for Student Review' && <div className="stack request-decision">
        {loadingOptions && <Loading label="Checking current capacities and clashes..." />}
        <label className="field"><span className="field-label">Exact replacement to approve</span><select value={replacement} disabled={busy || loadingOptions} onChange={event => setReplacement(event.target.value)}><option value="">Choose a replacement session</option>{alternatives.map(slot => <option key={slot.id} value={slot.id} disabled={slot.conflict || slot.remainingCapacity < 1}>{sessionLabel(slot)} · {slot.conflict ? 'Timetable clash' : `${slot.remainingCapacity} seats left`}{slot.requested ? ' · Requested by student' : ''}</option>)}</select></label>
        <label className="field"><span className="field-label">Response note <small>(optional)</small></span><textarea rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Add a short response for the student." /></label>
        <div className="slot-row-actions"><button type="button" className="btn btn-primary" disabled={busy || loadingOptions || !chosen || chosen.conflict || chosen.remainingCapacity < 1} onClick={() => decide('approve')}>{busy ? 'Saving...' : 'Approve selected session'}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => decide('reject')}>Reject request</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setSelectedId('')}>Close</button></div>
      </div>}
    </article>
  }
  return <section className="draft-section session-requests" id={`session-requests-${studentId}`} aria-label="Student session-change requests">
    <div className="workflow-checks-heading"><div className="request-section-heading"><h3>Student session-change requests {pending > 0 && <Badge tone="warning">{pending} Pending</Badge>}</h3></div><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setReload(value => value + 1)}>Refresh</button></div>
    {error && <ErrorNotice title="Request could not be completed" error={error} />}
    {message && <Notice tone="success">{message}</Notice>}
    {!requests && !error && <Loading label="Loading session-change requests..." />}
    {requests && <>
      {pending === 0 && <div className="request-empty-state" role="status"><p>No pending requests</p></div>}
      {pendingRequests.length > 0 && <PaginatedList noun="pending requests" defaultPageSize={3} pageSizes={[3, 5, 10]} className="request-list">{pendingRequests.map(requestCard)}</PaginatedList>}
      {pastRequests.length > 0 && <details className="request-history" open={pending === 0}><summary>Request history ({pastRequests.length})</summary><PaginatedList noun="past requests" defaultPageSize={3} pageSizes={[3, 5, 10]} className="request-list">{pastRequests.map(requestCard)}</PaginatedList></details>}
    </>}
  </section>
}
