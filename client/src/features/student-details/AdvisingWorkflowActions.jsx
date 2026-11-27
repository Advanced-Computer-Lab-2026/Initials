import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { ErrorNotice, Loading } from '../../components/ui'
import { focusError, readScheduleResponse, readableError } from './selectionFeedback'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/AuthContext'
import './ScheduleReview.css'

function issueText(issue) {
  const slots = issue.code === 'REQUIRED_SLOTS' && issue.message.match(/^(.*?): assign (\d+) (lecture|tutorial|lab) session(?:\(s\)|s)?; (\d+) selected\.$/)
  if (!slots) return { title: issue.message }
  const [, course, required, type, assigned] = slots
  return { title: `${course}: choose ${required} ${type}${Number(required) === 1 ? '' : 's'}`, detail: `${assigned} of ${required} assigned` }
}

function IssueGroup({ title, issues, stage, onNavigate, projectUrl, extraHoursUrl, requestsUrl }) {
  return <section className={`workflow-issue-group workflow-issue-group--${stage}`} aria-label={`${title} issues`}>
    <div className="workflow-issue-heading"><h4>{title}</h4></div>
    <ul>{issues.map((issue, index) => {
      const times = issue.code !== 'PENDING_SLOT_REQUESTS' && /SLOT|CLASH|CAPACITY/.test(issue.code)
      const courses = ['MISSING_MANDATORY', 'NO_COURSES', 'MISSING_OFFERING', 'MANDATORY_COURSE', 'BACHELOR_COURSES', 'CREDIT_ALLOWANCE', 'EMPTY_SCHEDULE', 'COMPLETED_COURSE', 'PREREQUISITES', 'SEMESTER_ELIGIBILITY', 'WRONG_TERM', 'WRONG_SEASON', 'UNPUBLISHED_OFFERING', 'STALE_CREDITS', 'INVALID_CREDITS', 'DUPLICATE_COURSE'].includes(issue.code)
      const text = issueText(issue)
      return <li key={`${issue.code}-${index}`}><Icon name={stage === 'review' ? 'alert' : 'info'} /><span className="workflow-issue-text">{issue.code === 'PAYMENT_CHOICE' && <small className="workflow-issue-owner">Student action</small>}{text.title}{text.detail && <small>{text.detail}</small>}</span>
        {onNavigate && (times || courses) && <button type="button" className="workflow-issue-action" onClick={() => onNavigate(times ? 'times' : 'courses', issue.courseOfferingId)}>{times ? 'View times' : 'View courses'}<Icon name="chevron-right" /></button>}
        {projectUrl && ['BACHELOR_ELIGIBILITY', 'BACHELOR_SEASON'].includes(issue.code) && <Link className="workflow-issue-action" to={projectUrl}>View project<Icon name="chevron-right" /></Link>}
        {extraHoursUrl && ['EXTRA_APPROVAL', 'EXTRA_HOURS_CHANGED'].includes(issue.code) && <Link className="workflow-issue-action" to={extraHoursUrl}>Extra-hours requests<Icon name="chevron-right" /></Link>}
        {issue.code === 'PENDING_SLOT_REQUESTS' && <a className="workflow-issue-action" href={requestsUrl}>View requests<Icon name="chevron-right" /></a>}
      </li>
    })}</ul>
  </section>
}

export default function AdvisingWorkflowActions({ studentId, termId, version, dirty, editable, onChanged, onNavigate, projectUrl }) {
  const { user } = useAuth()
  const extraHoursUrl = user?.role === 'coordinator' ? '/coordinator/extra-hours' : user?.role === 'ta' && user.inAdvisingSystem ? '/advisor/extra-hours' : null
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
      setMessage({ ready: 'Schedule shared for student review.', process: 'Schedule processed.', reopen: 'Schedule reopened as Draft.', 'return-to-draft': 'Schedule returned to Draft.' }[action] || body.message); setReason('')
      onChanged(body.schedule)
      setReload(value => value + 1)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }
  const structural = data?.validation.issues.filter(issue => issue.blocksReady) || []
  const processing = data?.validation.issues.filter(issue => !issue.blocksReady) || []
  return <section className="draft-section workflow-checks" aria-label="Schedule validation and processing">
    <div className="workflow-checks-heading"><h3>Schedule checks</h3><button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setReload(value => value + 1)}>Check again</button></div>
    {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice title="The schedule needs attention" error={error} /></div>}
    {message && <div className="workflow-validation-summary workflow-success-message" role="status"><Icon name="check" /><span>{message}</span></div>}
    {!data && !error && <Loading label="Checking courses, slots, credit hours and pending requests..." />}
    {data && <div className="workflow-review-layout"><div className="workflow-check-list">
      {structural.length === 0 && !message && <div className="workflow-validation-summary"><Icon name="check" /><span>Course and session checks passed</span></div>}
      {structural.length > 0 && <IssueGroup title="Fix before student review" issues={structural} stage="review" onNavigate={onNavigate} projectUrl={projectUrl} extraHoursUrl={extraHoursUrl} requestsUrl={`#session-requests-${studentId}`} />}
      </div><aside className="workflow-next-actions" aria-label="Schedule actions">
      {data.status === 'Draft' && editable && <section className="workflow-primary-action"><div className="workflow-action-heading"><h4>Student review</h4>{dirty && <p>Save course selections first.</p>}</div><button type="button" className="btn btn-primary" disabled={saving || dirty || !data.validation.valid} onClick={() => act('ready')}>{saving ? 'Saving...' : 'Mark ready for review'}</button></section>}
      {processing.length > 0 && <div className="workflow-check-list workflow-processing-checks">
        <IssueGroup title="Complete before final processing" issues={processing} stage="processing" onNavigate={onNavigate} projectUrl={projectUrl} extraHoursUrl={extraHoursUrl} requestsUrl={`#session-requests-${studentId}`} />
      </div>}
      {data.status === 'Ready for Student Review' && <section className="workflow-primary-action"><div className="workflow-action-heading"><h4>Finalize schedule</h4><p>{dirty ? 'Course selections are not saved.' : data.validation.processable ? 'All required checks passed.' : 'Resolve the outstanding checks first.'}</p></div><button type="button" className="btn btn-primary" disabled={saving || dirty || !data.validation.processable} onClick={() => act('process')}>{saving ? 'Processing...' : 'Process schedule'}</button></section>}
      {data.validation.deferredCourses?.length > 0 && <details className="workflow-deferred"><summary>Later courses ({data.validation.deferredCourses.length})</summary><ul>{data.validation.deferredCourses.map(course => <li key={course.id}><strong>{course.code}</strong> — {course.reason}</li>)}</ul></details>}
      {(data.status === 'Processed' || data.status === 'Ready for Student Review' || (data.status === 'Draft' && editable === false)) && <details className="workflow-edit-controls" open={data.status === 'Draft' && editable === false}>
        <summary>{data.status === 'Processed' ? 'Reopen schedule' : 'Edit schedule'}</summary>
        <form onSubmit={event => { event.preventDefault(); act(data.status === 'Processed' ? 'reopen' : 'return-to-draft') }}>
          <p className="field-hint">Student access paused. Courses and seats kept.</p>
          <label className="field"><span className="field-label">Reason for changes <span aria-hidden="true">*</span></span><textarea required maxLength={2000} rows={2} style={{ resize: 'none' }} value={reason} onChange={event => setReason(event.target.value)} placeholder="Explain what needs to change" disabled={saving} /></label>

          <div className="workflow-return-actions">
            <button type="submit" className="btn btn-secondary" disabled={saving || !reason.trim()}>{saving ? 'Returning to Draft...' : data.status === 'Processed' ? 'Reopen as draft' : 'Return to Draft'}</button>
            {data.status !== 'Processed' && <span className="workflow-return-warning">Pending session-change requests will be cancelled.</span>}
          </div>
        </form>
      </details>}
      </aside>
    </div>}
  </section>
}
