import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import MandatoryCourseSelection from './MandatoryCourseSelection'
import EligibleCourseList from './EligibleCourseList'
import CourseSlotSelection from './CourseSlotSelection'
import AdvisingWorkflowActions from './AdvisingWorkflowActions'
import StaffSlotRequests from './StaffSlotRequests'
import './AdvisingDraftCard.css'
import { creditHoursSummary, focusError, readableError, readScheduleResponse } from './selectionFeedback'

export default function AdvisingDraftCard({ studentId }) {
  const [data, setData] = useState(null)
  const [termId, setTermId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [mandatoryVersion, setMandatoryVersion] = useState(0)
  const [optionalVersion, setOptionalVersion] = useState(0)
  const [preview, setPreview] = useState(null)
  const errorRef = useRef(null)

  function announce(term, saved = false) {
    window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
      detail: { studentId, source: 'draft', saved, term: { id: term._id, name: `${term.season} ${term.academicYear}` } },
    }))
  }

  useEffect(() => {
    function refresh(event) {
      if (event.detail.studentId !== studentId || event.detail.source === 'draft') return
      setTermId(event.detail.term.id)
      if (event.detail.saved) setReload(value => value + 1)
    }
    window.addEventListener('bachelor-schedule-changed', refresh)
    return () => window.removeEventListener('bachelor-schedule-changed', refresh)
  }, [studentId])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const query = termId ? `?termId=${encodeURIComponent(termId)}` : ''
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}${query}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load the draft.')
        if (controller.signal.aborted) return
        setData(body)
        setPreview(null)
        const term = body.terms.find(term => String(term._id) === String(body.termId))
        if (term) window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
          detail: { studentId, source: 'draft', term: { id: term._id, name: `${term.season} ${term.academicYear}` } },
        }))
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, reload])

  async function create(event) {
    event.preventDefault()
    setSaving(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}`, {
        method: 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ termId: data.termId }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not create the draft.')
      setMessage({ termId: String(data.termId), text: body.message })
      setData(current => ({ ...current, schedule: body.schedule, canEdit: body.schedule.status === 'Draft' }))
      const term = data.terms.find(term => String(term._id) === String(data.termId))
      announce(term, true)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }

  async function saveDraft() {
    setSaving(true); setError(''); setMessage('')
    try {
      const pending = preview?.termId === data.termId && preview.dirty
      const path = `${API_BASE_URL}/advising-drafts/${studentId}${pending ? '/mandatory-courses' : ''}`
      const response = await fetch(path, { method: 'PUT', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ termId: data.termId, ...(pending ? { offeringIds: preview.offeringIds } : {}) }) })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not save the draft.')
      setData(current => ({ ...current, schedule: body.schedule }))
      setPreview(null)
      setOptionalVersion(value => value + 1)
      setMandatoryVersion(value => value + 1)
      setMessage({ termId: String(data.termId), text: 'Draft saved. Return to this student and term to continue editing later.' })
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }

  const currentPreview = preview?.termId === data?.termId ? preview : null
  const selectedHours = currentPreview?.hours ?? (data?.schedule?.courses || []).reduce((hours, course) => hours + course.creditHours, 0)
  const hours = creditHoursSummary(selectedHours, data?.creditHourAllowance?.allowedHours, Boolean(data?.schedule?.bachelorProject?.season))

  return <section className="advising-workflow-section" aria-label="Schedule builder">
    <div className="panel-body advising-draft-layout">
      <form className="draft-setup" onSubmit={create}>
        {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
        {message && message.termId === String(data?.termId) && <Notice tone="success">{message.text}</Notice>}
        {!data && !error && <Loading label="Loading draft details..." />}
        {data && <>
          <label className="field"><span className="field-label">Draft term</span><select disabled={saving} value={data.termId || ''} onChange={event => { setTermId(event.target.value); setMessage('') }}>
            {!data.terms.length && <option value="">No academic terms available</option>}
            {data.terms.map(term => <option key={term._id} value={term._id}>{term.season} {term.academicYear}{term.isCurrent ? ' (current term)' : ''}</option>)}
          </select></label>
          <p className="field-hint draft-summary">{data.schedule ? <><Badge plain>{data.schedule.status}</Badge> {data.schedule.status === 'Draft' ? `${data.schedule.courses.length} courses saved` : 'Selections are read-only.'}</> : 'Create a draft to start selecting courses.'}</p>
          {data.studentType === 'Normal' && data.schedule?.status === 'Processed' && !data.schedule.bachelorProject?.season && <p className="field-hint">Starting a draft keeps the assigned courses and seats. The schedule is hidden from the student while it is a draft.</p>}
          <div className="draft-actions">{(!data.schedule || (data.studentType === 'Normal' && data.schedule.status === 'Processed' && !data.schedule.bachelorProject?.season)) && <button className="btn btn-primary" type="submit" disabled={!data.termId || saving}>{saving ? 'Creating draft...' : data.schedule ? 'Edit assigned schedule as a draft' : 'Create draft'}</button>}
          {data.canEdit && <button type="button" className="btn btn-primary" onClick={saveDraft} disabled={saving}>{saving ? 'Saving...' : 'Save draft'}</button>}
          {data.schedule && <a className="draft-schedule-link" href="#student-weekly-schedule">View weekly schedule <span aria-hidden="true">↗</span></a>}</div>
        </>}
      </form>
      {data && <div className="draft-hours-summary" aria-label="Schedule credit hours" aria-live="polite">
        <dl>{[['Selected', hours.selected], ['Allowed', hours.allowed], ['Extra', hours.extra], ['Remaining', hours.remaining]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'} <small>hours</small></dd></div>)}</dl>
        <p className="field-hint">{currentPreview?.dirty ? 'Includes unsaved required-course selections. Save the draft before adding or removing other courses. ' : ''}{data.schedule?.bachelorProject?.season ? 'All courses accompanying the bachelor project count as extra hours. ' : ''}Allowed and remaining refer to the standard allowance; extra hours need approval.</p>
        {data.schedule?.updatedAt && <p className="field-hint">Last saved {new Date(data.schedule.updatedAt).toLocaleString()}</p>}
      </div>}
    </div>
    {data?.studentType !== 'Normal' && data?.schedule?.status === 'Draft' && <div className="panel-body"><MandatoryCourseSelection key={`${studentId}-${data.termId}-${reload}-${optionalVersion}`} studentId={studentId} termId={data.termId} disabled={saving || data.canEdit === false} onSelectionChange={setPreview} onSaved={schedule => {
      setData(current => ({ ...current, schedule }))
      setPreview(null)
      setMandatoryVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {data?.termId && <div className="panel-body"><EligibleCourseList key={`eligible-${studentId}-${data.termId}-${reload}-${mandatoryVersion}`} studentId={studentId} termId={data.termId} disabled={saving || currentPreview?.dirty} onChanged={schedule => {
      setData(current => ({ ...current, schedule }))
      setPreview(null)
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {data?.schedule && <div className="panel-body"><CourseSlotSelection key={`slots-${studentId}-${data.termId}`} studentId={studentId} termId={data.termId} version={`${reload}-${mandatoryVersion}-${optionalVersion}`} disabled={saving || currentPreview?.dirty} onSaved={schedule => {
      setData(current => ({ ...current, schedule }))
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {data?.studentType === 'Advising' && data.schedule && <div className="panel-body"><StaffSlotRequests studentId={studentId} termId={data.termId} version={`${reload}-${mandatoryVersion}-${optionalVersion}-${data.schedule.updatedAt}`} status={data.schedule.status} onChanged={schedule => {
      setData(current => ({ ...current, schedule }))
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {data?.studentType === 'Advising' && data.schedule && <div className="panel-body"><AdvisingWorkflowActions studentId={studentId} termId={data.termId} version={`${reload}-${mandatoryVersion}-${optionalVersion}-${data.schedule.updatedAt}`} editable={data.canEdit} dirty={Boolean(currentPreview?.dirty)} onChanged={schedule => {
      setData(current => ({ ...current, schedule, canEdit: schedule.status === 'Draft' }))
      setPreview(null)
      setMandatoryVersion(value => value + 1)
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
  </section>
}
