import { useEffect, useId, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import { creditLimitMessage, focusError, readableError } from './selectionFeedback'
import './BachelorProjectCard.css'

export default function MandatoryCourseSelection({ studentId, termId, onSaved, onSelectionChange, disabled = false, readOnly = false }) {
  const [data, setData] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const errorRef = useRef(null)
  const formId = useId()
  function reportError(message) { setError(message); focusError(errorRef) }
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/mandatory-courses?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Could not load mandatory courses.')
        if (controller.signal.aborted) return
        setData(body)
        const saved = new Set((body.schedule?.courses || []).map(course => String(course.courseOffering)))
        const ids = body.candidates.filter(course => saved.has(String(course.offeringId))).map(course => String(course.offeringId))
        setSelectedIds(ids)
        onSelectionChange?.({ termId, offeringIds: ids, hours: (body.schedule?.courses || []).reduce((hours, course) => hours + course.creditHours, 0), dirty: false })
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, reload, onSelectionChange])

  async function save(event) {
    event.preventDefault()
    if (creditIssue) return reportError(creditIssue)
    setSaving(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/mandatory-courses`, {
        method: 'PUT', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ termId, offeringIds: selectedIds }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Could not save mandatory courses.')
      setData(current => ({ ...current, schedule: body.schedule }))
      setMessage(body.message)
      onSaved(body.schedule)
      setReload(value => value + 1)
    } catch (err) { reportError(readableError(err)) }
    finally { setSaving(false) }
  }

  if (!data && !error) return <Loading label="Loading mandatory courses..." />
  const selected = data?.candidates.filter(course => selectedIds.includes(String(course.offeringId))) || []
  const mandatoryHours = selected.reduce((hours, course) => hours + course.creditHours, 0)
  const mandatoryOfferingIds = new Set((data?.candidates || []).map(course => String(course.offeringId)))
  const otherHours = (data?.schedule?.courses || []).filter(course => !mandatoryOfferingIds.has(String(course.courseOffering))).reduce((hours, course) => hours + course.creditHours, 0)
  const creditIssue = creditLimitMessage([...selected.map(course => ({ id: course.id, creditHours: course.creditHours })), ...(data?.otherCourses || [])], data?.allowedHours, data?.creditApprovals || [], data?.extraHoursAllowed)
  const total = mandatoryHours + otherHours
  const remaining = data?.allowedHours === null ? null : data?.allowedHours - total
  const currentCandidates = (data?.candidates || []).filter(course => !course.unavailableReason || selectedIds.includes(String(course.offeringId)))
  const deferredCandidates = (data?.candidates || []).filter(course => course.unavailableReason && !selectedIds.includes(String(course.offeringId)))

  return <section className="draft-section" aria-labelledby="mandatory-selection-title">
    <div className="builder-required-heading"><h3 id="mandatory-selection-title">Required courses</h3>{data && !readOnly && <button form={formId} className="btn btn-primary btn-sm" disabled={disabled || saving || data.schedule?.status !== 'Draft'} type="submit">{saving ? 'Saving...' : 'Save selection'}</button>}</div>
    <div className="stack">
      {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
      {message && <Notice tone="success">{message}</Notice>}
      {data && <form id={formId} className="stack builder-required-form" onSubmit={save}>
        <div aria-live="polite">
          {creditIssue ? <p className="selection-error" role="alert">{creditIssue}</p> : remaining !== null && remaining <= 0 && <p className="selection-help">The standard allowance is full. Additional courses require extra-hours approval.</p>}
        </div>
        {!currentCandidates.length && <p className="field-hint">No required courses are available for selection in this term.</p>}
        {currentCandidates.map(course => <label key={course.id} className="bachelor-course">
          <input type="checkbox" checked={selectedIds.includes(String(course.offeringId))} disabled={disabled || saving || data.schedule?.status !== 'Draft' || (Boolean(course.unavailableReason || course.selectionMessage) && !selectedIds.includes(String(course.offeringId)))} onChange={() => {
            setError(''); setMessage('')
            const id = String(course.offeringId)
            const next = selectedIds.includes(id) ? selectedIds.filter(value => value !== id) : [...selectedIds, id]
            setSelectedIds(next)
            const saved = data.candidates.filter(candidate => data.schedule.courses.some(assignment => String(assignment.courseOffering) === String(candidate.offeringId))).map(candidate => String(candidate.offeringId))
            onSelectionChange?.({ termId, offeringIds: next, hours: otherHours + data.candidates.filter(candidate => next.includes(String(candidate.offeringId))).reduce((hours, candidate) => hours + candidate.creditHours, 0), dirty: next.length !== saved.length || next.some(value => !saved.includes(value)) })
          }} />
          <span><strong>{course.code} - {course.name}</strong><small style={{ display: 'block', color: 'var(--text-muted)' }}>{course.creditHours} hours - {course.reasons.map(reason => reason === 'failed' ? 'Failed' : 'Unattended').join(', ')}</small>{course.unavailableReason && <small style={{ display: 'block', color: 'var(--text-muted)' }}>{course.unavailableReason}</small>}{course.selectionMessage && <small style={{ display: 'block' }} className="selection-help">{course.selectionMessage}</small>}</span>
          <Badge plain>{course.settlementMessage ? 'Awaiting student settlement' : course.selectionMessage ? 'Extra hours required' : course.removalApproved ? 'Optional — removal approved' : course.unavailableReason ? 'Unavailable this term' : 'Required'}</Badge>
        </label>)}
        {deferredCandidates.length > 0 && <details className="workflow-deferred"><summary>Later courses ({deferredCandidates.length})</summary><ul>{deferredCandidates.map(course => <li key={course.id}><strong>{course.code}</strong> — {course.unavailableReason}</li>)}</ul></details>}
        {!readOnly && !data.schedule && <p className="field-hint">Create a draft to select required courses.</p>}
      </form>}
    </div>
  </section>
}
