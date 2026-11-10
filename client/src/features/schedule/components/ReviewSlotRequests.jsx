import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../../components/ui'
import { readScheduleResponse, readableError } from '../../student-details/selectionFeedback'

export default function ReviewSlotRequests({ schedule, onChanged }) {
  const [requests, setRequests] = useState(null)
  const [original, setOriginal] = useState('')
  const [replacement, setReplacement] = useState('')
  const [options, setOptions] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [reload, setReload] = useState(0)
  const termId = schedule.term.id
  const canRequest = schedule.canRequestSlotChange === true
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`${API_BASE_URL}/advising-slot-requests?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message)
        if (!controller.signal.aborted) setRequests(body.requests)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [termId, reload])
  useEffect(() => {
    if (!original || !canRequest) return
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setLoadingOptions(true); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-slot-requests/options?termId=${termId}&originalSlotId=${original}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message)
        if (!controller.signal.aborted) setOptions(body.options)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
      finally { if (!controller.signal.aborted) setLoadingOptions(false) }
    }
    load()
    return () => controller.abort()
  }, [original, termId, canRequest])
  const label = slot => `${slot.courseCode ? `${slot.courseCode} · ` : ''}${slot.type} · ${slot.day} ${slot.startTime}–${slot.endTime}`
  async function save(requestId) {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/advising-slot-requests${requestId ? `/${requestId}` : ''}`, {
        method: requestId ? 'DELETE' : 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ termId, originalSlotId: original, replacementSlotId: replacement }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message)
      setMessage(body.message); setOriginal(''); setReplacement(''); setOptions([])
      setReload(value => value + 1)
      onChanged()
    } catch (err) { setError(readableError(err)) }
    finally { setBusy(false) }
  }
  return <section className="panel print:hidden" style={{ marginTop: 24 }}>
    <div className="panel-header"><h2>Session change requests</h2></div>
    <div className="panel-body stack">
      {error && <ErrorNotice error={error} title="Request could not be completed" />}
      {message && <Notice tone="success">{message}</Notice>}
      {canRequest ? <form className="stack" onSubmit={event => { event.preventDefault(); save() }}>
        <p className="field-hint">Your schedule is read-only. You can request a different session before it is processed; your current seat stays assigned until approval.</p>
        <label className="field"><span className="field-label">Assigned session</span><select required disabled={busy} value={original} onChange={event => { setOriginal(event.target.value); setReplacement(''); setOptions([]) }}><option value="">Choose a session</option>{schedule.sessions.map(slot => <option key={slot.id} value={slot.id}>{label(slot)}</option>)}</select></label>
        {loadingOptions && <Loading label="Checking alternative sessions..." />}
        {original && !loadingOptions && <label className="field"><span className="field-label">Requested session</span><select required value={replacement} disabled={busy} onChange={event => setReplacement(event.target.value)}><option value="">Choose an available alternative</option>{options.map(slot => <option key={slot.id} value={slot.id} disabled={slot.conflict || !slot.remainingCapacity}>{label(slot)} · {slot.conflict ? 'Timetable clash' : `${slot.remainingCapacity} seats left`}</option>)}</select></label>}
        {original && !loadingOptions && options.length === 0 && <p className="field-hint">No alternative sessions are available for this course and session type.</p>}
        <div><button type="submit" className="btn btn-primary" disabled={busy || !replacement || loadingOptions}>{busy ? 'Saving...' : 'Submit change request'}</button></div>
      </form> : <p className="field-hint">This schedule is final. New pre-processing slot-change requests are closed.</p>}
      {requests?.map(request => <div key={request._id} className="stack"><div className="workflow-stage-action"><span>{request.courseOffering?.course?.courseCode || schedule.sessions.find(slot => slot.id === request.originalSlot)?.courseCode || 'Session change'} <Badge plain>{request.status}</Badge></span>{canRequest && request.status === 'Pending' && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => save(request._id)}>Withdraw request</button>}</div>{request.approvedSlot && <p className="field-hint">Approved: {label(request.approvedSlot)}</p>}{request.responseNote && <p className="field-hint">Advisor response: {request.responseNote}</p>}</div>)}
    </div>
  </section>
}
