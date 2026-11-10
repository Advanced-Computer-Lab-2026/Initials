import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import { focusError, readScheduleResponse, readableError } from './selectionFeedback'

export default function AdvisingWorkflowActions({ studentId, termId, version, dirty, editable, onChanged }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [reason, setReason] = useState('')
  const errorRef = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/validation?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not validate the schedule.')
        if (!controller.signal.aborted) setData(body)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, version, reload])

  async function act(action) {
    setSaving(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/${action}`, {
        method: 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ termId, expectedUpdatedAt: data.scheduleUpdatedAt, ...(['reopen', 'return-to-draft'].includes(action) ? { reason: reason.trim() } : {}) }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) {
        if (body.validation) setData(current => ({ ...current, validation: body.validation }))
        throw new Error(body.message || 'The schedule could not be updated.')
      }
      setMessage(body.message); setReason('')
      onChanged(body.schedule)
      setReload(value => value + 1)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }
  const structural = data?.validation.issues.filter(issue => issue.blocksReady) || []
  const processing = data?.validation.issues.filter(issue => !issue.blocksReady) || []
  return <section className="draft-section workflow-checks" aria-label="Schedule validation and processing">
    <div className="workflow-checks-heading"><h3>Validate and finalize</h3><button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setReload(value => value + 1)}>Refresh checks</button></div>
    {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice title="The schedule needs attention" error={error} /></div>}
    {message && <Notice tone="success">{message}</Notice>}
    {!data && !error && <Loading label="Checking courses, slots, credit hours and pending requests..." />}
    {dirty && <Notice>Save your course selections before marking the schedule ready or processing it.</Notice>}
    {data && <div className="stack">
      <div><Badge tone={structural.length ? 'warning' : 'success'}>{structural.length ? `${structural.length} schedule issue${structural.length === 1 ? '' : 's'}` : 'Schedule checks passed'}</Badge></div>
      {structural.length > 0 && <div className="workflow-issue-group"><h4>Complete these before student review</h4><ul>{structural.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}</li>)}</ul></div>}
      {processing.length > 0 && <div className="workflow-issue-group"><h4>Resolve these before processing</h4><ul>{processing.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}</li>)}</ul></div>}
      {data.validation.deferredCourses?.length > 0 && <details className="workflow-deferred"><summary>{data.validation.deferredCourses.length} courses for a later term or after prerequisites</summary><p className="field-hint">These are not missing from this term's schedule. A course being taken now must be completed before it satisfies another course's prerequisite.</p><ul>{data.validation.deferredCourses.map(course => <li key={course.id}><strong>{course.code}</strong> — {course.reason}</li>)}</ul></details>}
      {data.status === 'Draft' && editable && <div className="workflow-stage-action"><p className="field-hint">Fix the issues using the course and session controls above, then share the completed schedule as read-only.</p><button type="button" className="btn btn-primary" disabled={saving || dirty || !data.validation.valid} onClick={() => act('ready')}>{saving ? 'Saving...' : 'Mark Ready for Student Review'}</button></div>}
      {data.status === 'Ready for Student Review' && <div className="workflow-stage-action"><p className="field-hint">Processing finalizes the schedule and enables downloading. All Pending slot-change requests, required approvals and payment choices must be resolved.</p><button type="button" className="btn btn-primary" disabled={saving || dirty || !data.validation.processable} onClick={() => act('process')}>{saving ? 'Processing...' : 'Process schedule'}</button></div>}
      {(data.status === 'Processed' || data.status === 'Ready for Student Review' || (data.status === 'Draft' && editable === false)) && <form className="stack" onSubmit={event => { event.preventDefault(); act(data.status === 'Processed' ? 'reopen' : 'return-to-draft') }}>
        <label className="field"><span className="field-label">Reason for returning to Draft <span aria-hidden="true">*</span></span><textarea required maxLength={2000} rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="For example: correct missing courses or assigned sessions." disabled={saving} /></label>
        <p className="field-hint">Reopening preserves selected courses and seats, returns the schedule to Draft, and hides it from the student until it is validated and marked ready again.</p>
        {data.status !== 'Processed' && <p className="field-hint">Pending session-change requests will be cancelled with this reason. The request records are kept.</p>}
        <div><button type="submit" className="btn btn-secondary" disabled={saving || !reason.trim()}>{saving ? 'Returning to Draft...' : data.status === 'Processed' ? 'Reopen as draft' : 'Return to Draft to fix issues'}</button></div>
      </form>}
    </div>}
  </section>
}
