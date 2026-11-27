import { createPortal } from 'react-dom'
import { useEffect, useId, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading } from '../../components/ui'
import Icon from '../../components/Icon'
import MandatoryCourseSelection from './MandatoryCourseSelection'
import EligibleCourseList from './EligibleCourseList'
import CourseSlotSelection from './CourseSlotSelection'
import AdvisingWorkflowActions from './AdvisingWorkflowActions'
import StaffSlotRequests from './StaffSlotRequests'
import './AdvisingDraftCard.css'
import './ScheduleBuilder.css'
import { creditHoursSummary, focusError, readableError, readScheduleResponse } from './selectionFeedback'

export default function AdvisingDraftCard({ actionsTarget, studentId, initialTermId = '', preferences, projectUrl }) {
  const [data, setData] = useState(null)
  const [termId, setTermId] = useState(initialTermId)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [mandatoryVersion, setMandatoryVersion] = useState(0)
  const [optionalVersion, setOptionalVersion] = useState(0)
  const [preview, setPreview] = useState(null)
  const errorRef = useRef(null)
  const tabsId = useId()
  const [activeTab, setActiveTab] = useState('courses')
  const [visitedTabs, setVisitedTabs] = useState(['courses'])
  const [timesCourse, setTimesCourse] = useState(null)
  const tabs = [
    { id: 'courses', label: 'Courses', icon: 'book' },
    { id: 'times', label: 'Course times', icon: 'calendar' },
    ...(data?.studentType === 'Normal' ? [] : [{ id: 'review', label: 'Review & requests', icon: 'check' }]),
  ]

  function activateTab(id) {
    setActiveTab(id)
    setVisitedTabs(previous => previous.includes(id) ? previous : [...previous, id])
  }

  function changeTerm(id) {
    setTermId(id)
    setMessage('')
    setActiveTab('courses')
    setVisitedTabs(['courses'])
  }

  function navigateToIssue(tab, offeringId) {
    if (tab === 'times' && offeringId) setTimesCourse({ offeringId, termId: data.termId })
    activateTab(tab)
  }

  function moveTab(event, id) {
    const enabled = tabs.filter(tab => tab.id === 'courses' || data?.schedule)
    const index = enabled.findIndex(tab => tab.id === id)
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % enabled.length
    else if (event.key === 'ArrowLeft') next = (index + enabled.length - 1) % enabled.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = enabled.length - 1
    else return
    event.preventDefault()
    activateTab(enabled[next].id)
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]:not(:disabled)')[next].focus()
  }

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
      setMessage({ termId: String(data.termId), text: 'Draft created.' })
      setData(current => ({ ...current, schedule: body.schedule, scheduleStatus: body.schedule.status, canEdit: body.schedule.status === 'Draft' }))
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
      setMessage({ termId: String(data.termId), text: 'Draft saved.' })
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }

  const currentPreview = preview?.termId === data?.termId ? preview : null
  const selectedHours = currentPreview?.hours ?? (data?.schedule?.courses || []).reduce((hours, course) => hours + course.creditHours, 0)
  const hours = creditHoursSummary(selectedHours, data?.creditHourAllowance?.allowedHours, Boolean(data?.schedule?.bachelorProject?.season))
  const readOnly = Boolean(data?.schedule && data.canEdit === false)
  const selectedTerm = data?.terms.find(term => String(term._id) === String(data.termId))
  const alternativeTerm = data?.normalPlan?.courseworkNow && selectedTerm?.season === 'Winter'
    ? data.terms.find(term => term.season === 'Spring' && term.academicYear === selectedTerm.academicYear) : null

  const requiredCourses = data?.studentType !== 'Normal' && data?.schedule ? <MandatoryCourseSelection key={`${studentId}-${data.termId}-${reload}-${optionalVersion}`} studentId={studentId} termId={data.termId} readOnly={data.canEdit === false} disabled={saving || data.canEdit === false} onSelectionChange={setPreview} onSaved={schedule => {
      setData(current => ({ ...current, schedule }))
      setPreview(null)
      setMandatoryVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /> : null

  return <div className="schedule-builder-container">
    {actionsTarget ? createPortal(
    <div className="builder-edit-shortcut">{readOnly && data.studentType === 'Advising' && activeTab !== 'times' && <button type="button" className="builder-lock-indicator" onClick={() => activateTab('review')} title="Open Review & requests to return the schedule to draft." aria-label="Return to draft to edit. Open Review and requests."><Icon name="info" />Return to draft to edit<Icon name="chevron-right" /></button>}</div>, actionsTarget) : (
    <div className="builder-edit-shortcut">{readOnly && data.studentType === 'Advising' && activeTab !== 'times' && <button type="button" className="builder-lock-indicator" onClick={() => activateTab('review')} title="Open Review & requests to return the schedule to draft." aria-label="Return to draft to edit. Open Review and requests."><Icon name="info" />Return to draft to edit<Icon name="chevron-right" /></button>}</div>
    )}
    <section className="advising-workflow-section schedule-builder" aria-label="Schedule builder">
    {error && <div className="builder-notices">
      {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
    </div>}
    {!data && !error && <Loading label="Loading draft details..." />}
    {data && <>
      <form className="builder-toolbar" onSubmit={create}>
        <label className="field builder-term-control"><Icon name="calendar" /><span className="sr-only">Academic term</span><select disabled={saving} value={data.termId || ''} onChange={event => changeTerm(event.target.value)}>
          {!data.terms.length && <option value="">No academic terms available</option>}
          {data.terms.map(term => <option key={term._id} value={term._id}>{term.season} {term.academicYear}{term.isCurrent ? ' (current)' : ''}</option>)}
        </select></label>
        {data.canEdit && message && message.termId === String(data.termId) && <span className="builder-save-confirmation" role="status"><Icon name="check" />{message.text}</span>}
        <div className="builder-save-state">
          <div>{data.schedule ? <Badge plain>{data.scheduleStatus || data.schedule.status}</Badge> : <Badge plain>No draft</Badge>}
          {currentPreview?.dirty && <Badge tone="warning">Unsaved changes</Badge>}
</div>
        </div>
        <div className="builder-primary-action">
          {(!data.schedule || (data.studentType === 'Normal' && data.schedule.status === 'Processed' && !data.schedule.bachelorProject?.season)) && <button className="btn btn-primary" type="submit" disabled={!data.termId || saving}>{saving ? 'Creating draft...' : data.schedule ? 'Edit as draft' : 'Create draft'}</button>}
          {data.canEdit && <button type="button" className="btn btn-primary" onClick={saveDraft} disabled={saving}>{saving ? 'Saving...' : 'Save draft'}</button>}
        </div>
      </form>
      {data.studentType === 'Normal' && data.schedule?.status === 'Processed' && !data.schedule.bachelorProject?.season && <p className="builder-state-note">Editing as a draft keeps assigned courses and seats, and hides the schedule from the student.</p>}
      <div className="builder-hours" aria-label="Schedule credit hours" aria-live="polite">
        <dl>{[['Selected', hours.selected], ['Allowed', hours.allowed], ['Extra', hours.extra], ['Remaining', hours.remaining]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'} <small>hours</small></dd></div>)}</dl>
        {data.schedule?.bachelorProject?.season && <p>Bachelor project: all accompanying courses count as extra hours.</p>}
      </div>
      {preferences && <section className="builder-preferences" aria-label="Student preferences"><div className="builder-preferences-heading"><Icon name="sliders" /><h3>Student preferences</h3></div><div>{preferences}</div></section>}
      <div className="builder-tabs" role="tablist" aria-label="Schedule builder">
        {tabs.map(tab => <button key={tab.id} type="button" role="tab" id={`${tabsId}-${tab.id}`} aria-controls={`${tabsId}-${tab.id}-panel`} aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1} disabled={tab.id !== 'courses' && !data.schedule} onClick={() => activateTab(tab.id)} onKeyDown={event => moveTab(event, tab.id)}><Icon name={tab.icon} />{tab.label}</button>)}
      </div>
    </>}
    <div className="builder-content">
    <div className="builder-tab-panel" role="tabpanel" id={`${tabsId}-courses-panel`} aria-labelledby={`${tabsId}-courses`} hidden={activeTab !== 'courses'}>
      {data && !data.schedule && <div className="builder-empty">No draft for this term</div>}
    <div className="builder-course-columns">
    {data?.termId && data?.schedule && <div className="builder-course-workspace"><EligibleCourseList requiredCourses={requiredCourses} alternativeTerm={alternativeTerm} onChooseTerm={changeTerm} key={`eligible-${studentId}-${data.termId}-${reload}-${mandatoryVersion}`} studentId={studentId} termId={data.termId} disabled={saving || currentPreview?.dirty} onChanged={schedule => {
      setData(current => ({ ...current, schedule }))
      setPreview(null)
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    </div>
    </div>
    <div className="builder-tab-panel builder-times-panel" role="tabpanel" id={`${tabsId}-times-panel`} aria-labelledby={`${tabsId}-times`} hidden={activeTab !== 'times'}>
    {visitedTabs.includes('times') && data?.schedule && <div className="builder-section"><CourseSlotSelection key={`slots-${studentId}-${data.termId}`} studentId={studentId} termId={data.termId} onReview={() => activateTab('review')} scheduleLockShown={readOnly && data.studentType === 'Advising' && activeTab !== 'times'} selectionRequest={timesCourse?.termId === data.termId ? timesCourse : null} version={`${reload}-${mandatoryVersion}-${optionalVersion}`} disabled={saving || currentPreview?.dirty} onSaved={schedule => {
      setData(current => ({ ...current, schedule }))
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    </div>
    {data?.studentType === 'Advising' && <div className="builder-tab-panel builder-tab-panel--review" role="tabpanel" id={`${tabsId}-review-panel`} aria-labelledby={`${tabsId}-review`} hidden={activeTab !== 'review'}>
    {visitedTabs.includes('review') && data?.schedule && <div className="builder-section builder-review"><AdvisingWorkflowActions onNavigate={navigateToIssue} projectUrl={projectUrl} studentId={studentId} termId={data.termId} version={`${reload}-${mandatoryVersion}-${optionalVersion}-${data.schedule.updatedAt}`} editable={data.canEdit} dirty={Boolean(currentPreview?.dirty)} onChanged={schedule => {
      setMessage('')
      setData(current => ({ ...current, schedule, scheduleStatus: schedule.status, canEdit: schedule.status === 'Draft' }))
      setPreview(null)
      setMandatoryVersion(value => value + 1)
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {visitedTabs.includes('review') && data.schedule && <div className="builder-request-section"><StaffSlotRequests studentId={studentId} termId={data.termId} version={`${reload}-${mandatoryVersion}-${optionalVersion}-${data.schedule.updatedAt}`} status={data.schedule.status} onChanged={schedule => {
      setData(current => ({ ...current, schedule }))
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    </div>}
    </div>
    {data?.schedule && <footer className="builder-save-footer"><span>{data.schedule.courses.length} courses in this schedule</span>{data.schedule.updatedAt && <span>Last saved <time dateTime={data.schedule.updatedAt}>{new Date(data.schedule.updatedAt).toLocaleString()}</time></span>}</footer>}
    </section>
  </div>
}
