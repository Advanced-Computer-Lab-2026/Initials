import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import { readScheduleResponse, readableError } from './selectionFeedback'

const sessionLabel = slot => slot ? `${slot.type} · ${slot.day} ${slot.startTime}–${slot.endTime} · group ${slot.groupNumber}` : 'Session unavailable'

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
  const pending = requests?.filter(request => request.status === 'Pending').length || 0
  return <section className="draft-section" aria-label="Student session-change requests">
    <div className="workflow-checks-heading"><h3>Student session-change requests {pending > 0 && <Badge tone="warning">{pending} Pending</Badge>}</h3><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setReload(value => value + 1)}>Refresh requests</button></div>
    {error && <ErrorNotice title="Request could not be completed" error={error} />}
    {message && <Notice tone="success">{message}</Notice>}
    {!requests && !error && <Loading label="Loading session-change requests..." />}
    {requests?.length === 0 && <p className="field-hint">No requests in this term. Once the schedule is ready, the student can request a different session from My schedule.</p>}
    <div className="stack">{requests?.map(request => <article className="slot-request-card" key={request._id}>
      <div className="workflow-checks-heading"><strong>{request.courseOffering?.course?.courseCode || 'Course session'}</strong><Badge plain>{request.status}</Badge></div>
      <dl className="detail-grid"><div><dt>Assigned when requested</dt><dd>{sessionLabel(request.originalSlot)}</dd></div><div><dt>Student requested</dt><dd>{request.replacementSlot ? sessionLabel(request.replacementSlot) : 'Advisor to choose'}</dd></div>{request.preferenceNote && <div><dt>Student preference</dt><dd>{request.preferenceNote}</dd></div>}{request.approvedSlot && <div><dt>Approved replacement</dt><dd>{sessionLabel(request.approvedSlot)}</dd></div>}</dl>
      {request.responseNote && <p className="field-hint">Response: {request.responseNote}</p>}
      {request.status === 'Pending' && status === 'Ready for Student Review' && selectedId !== request._id && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { setSelectedId(request._id); setNote(''); setMessage('') }}>Review request</button>}
      {selectedId === request._id && status === 'Ready for Student Review' && <div className="stack">
        {loadingOptions && <Loading label="Checking current capacities and clashes..." />}
        <label className="field"><span className="field-label">Exact replacement to approve</span><select value={replacement} disabled={busy || loadingOptions} onChange={event => setReplacement(event.target.value)}><option value="">Choose a replacement session</option>{alternatives.map(slot => <option key={slot.id} value={slot.id} disabled={slot.conflict || slot.remainingCapacity < 1}>{sessionLabel(slot)} · {slot.conflict ? 'Timetable clash' : `${slot.remainingCapacity} seats left`}{slot.requested ? ' · Requested by student' : ''}</option>)}</select></label>
        <label className="field"><span className="field-label">Response note <small>(optional)</small></span><textarea rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} disabled={busy} placeholder="Add a short response for the student." /></label>
        <div className="slot-row-actions"><button type="button" className="btn btn-primary" disabled={busy || loadingOptions || !chosen || chosen.conflict || chosen.remainingCapacity < 1} onClick={() => decide('approve')}>{busy ? 'Saving...' : 'Approve selected session'}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => decide('reject')}>Reject request</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setSelectedId('')}>Close</button></div>
      </div>}
    </article>)}</div>
  </section>
}
