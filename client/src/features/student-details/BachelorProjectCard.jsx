import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import './BachelorProjectCard.css'
import { creditLimitMessage, focusError, readableError, readScheduleResponse } from './selectionFeedback'
import BachelorStatusNotice from './BachelorStatusNotice'

export default function BachelorProjectCard({ studentId, onSaved, onEligibilityChange, initialTermId = '', scheduleUrl }) {
  const [data, setData] = useState(null)
  const [termId, setTermId] = useState(initialTermId)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [planError, setPlanError] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const errorRef = useRef(null)
  const planErrorRef = useRef(null)
  function reportError(message) { setError(message); focusError(errorRef) }

  useEffect(() => {
    function refresh(event) {
      if (event.detail.studentId !== studentId || event.detail.source !== 'draft') return
      if (!/^(Winter|Spring) /.test(event.detail.term.name)) return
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
        const response = await fetch(`${API_BASE_URL}/bachelor-projects/${studentId}${query}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load the bachelor project.')
        if (controller.signal.aborted) return
        setData(body)
        onEligibilityChange?.(body.canBuildSchedule ?? body.eligibility.eligible === true)
        const term = body.terms.find(term => String(term._id) === String(body.termId))
        if (term) window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
          detail: { studentId, source: 'bachelor', term: { id: term._id, name: `${term.season} ${term.academicYear}` } },
        }))
      } catch (err) {
        if (!controller.signal.aborted) setError(readableError(err))
      }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, reload, onEligibilityChange])

  async function changeProjectSemester(projectSemester) {
    setSaving(true); setError(''); setPlanError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/bachelor-projects/${studentId}/semester-plan`, {
        method: 'PUT', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectSemester }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not save the semester choice.')
      setReload(value => value + 1)
      if (term) window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
        detail: { studentId, source: 'bachelor', saved: true, term: { id: term._id, name: termLabel } },
      }))
    } catch (err) { setPlanError(readableError(err)); focusError(planErrorRef) }
    finally { setSaving(false) }
  }

  async function save(event) {
    event.preventDefault()
    if (creditIssue) return reportError(creditIssue)
    if (exceedsLimit) return reportError('Choose at most two core courses and two humanities, four courses total.')
    if (invalidSelection) return reportError('Review the courses in Build schedule. Remove unavailable or disallowed non-mandatory courses before adding the project.')
    if (hasOptional && missingMandatory.length) return reportError('Select and save the required courses in Build schedule before adding optional courses.')
    setSaving(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/bachelor-projects/${studentId}`, {
        method: 'PUT', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ termId: data.termId, offeringIds }),
      })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not save the bachelor project.')
      setMessage(`Bachelor project added to ${termLabel}. Existing draft courses were kept.`)
      setReload(value => value + 1)
      window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
        detail: { studentId, source: 'bachelor', saved: true, term: { id: term._id, name: termLabel } },
      }))
      onSaved?.()
    } catch (err) { reportError(readableError(err)) }
    finally { setSaving(false) }
  }

  const hasProject = Boolean(data?.schedule?.bachelorProject?.season)
  const eligible = data?.eligibility.eligible
  const normalSemesterBlocked = data?.studentType === 'Normal' && data.normalPlan && ![8, 10].includes(data.normalPlan.currentSemester)
  const canEdit = eligible === true && !data.projectRestriction && ['Not Started', 'Draft', 'Reopened'].includes(data.scheduleStatus) && data.schedule?.status === 'Draft'
  const term = data?.terms.find(term => String(term._id) === String(data.termId))
  const termLabel = term ? `${term.season} ${term.academicYear}` : 'the selected term'
  const offeringIds = (data?.schedule?.courses || []).map(course => String(course.courseOffering))
  const selected = data?.offerings.filter(offering => offeringIds.includes(offering.id)) || []
  const unavailableIds = offeringIds.filter(id => !selected.some(offering => offering.id === id))
  const creditIssue = creditLimitMessage(selected.map(course => ({ id: course.courseId, creditHours: course.creditHours })), data?.allowedHours, data?.creditApprovals || [], data?.extraHoursAllowed)
  const coreCount = selected.filter(offering => offering.category === 'core').length
  const humanitiesCount = selected.filter(offering => offering.category === 'humanities').length
  const exceedsLimit = offeringIds.length > 4 || coreCount > 2 || humanitiesCount > 2
  const missingMandatory = (data?.mandatoryOfferingIds || []).filter(id => !offeringIds.includes(id))
  const hasOptional = offeringIds.some(id => !(data?.mandatoryOfferingIds || []).includes(id))
  const invalidSelection = unavailableIds.length > 0 || selected.some(offering => offering.unavailableReason) || (offeringIds.length > 0 && !data?.extraHoursAllowed)
  return <section className="advising-workflow-section bachelor-panel" aria-label="Bachelor project options">
    <div className="panel-body stack">
      {data && eligible === true && <div><Badge tone={!data.projectRestriction ? 'success' : 'warning'}>{data.projectRestriction ? 'Cannot add another attempt' : hasProject ? 'Added to draft' : 'Eligible'}</Badge></div>}
      {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice title={data ? 'Changes could not be saved' : 'Bachelor details are unavailable'} error={error} onRetry={!data ? () => setReload(value => value + 1) : undefined} /></div>}
      {message && <Notice tone="success">{message}</Notice>}
      {!data && !error && <Loading label="Loading bachelor project..." />}
      {data?.normalPlan && data.canBuildSchedule && <div className="normal-project-plan">
        <label className="field"><span className="field-label">Bachelor project semester</span>
          <select value={data.normalPlan.projectSemester} disabled={saving} aria-invalid={Boolean(planError)} aria-describedby={planError ? `project-semester-error-${studentId}` : undefined} onChange={event => changeProjectSemester(Number(event.target.value))}>
            <option value={8}>Semester 8 — project first</option>
            <option value={10}>Semester 10 — courses first</option>
          </select>
        </label>
        {planError && <p ref={planErrorRef} id={`project-semester-error-${studentId}`} className="project-semester-error" role="alert" tabIndex={-1}>{planError}</p>}
      </div>}
      {data && eligible !== true && !(data.normalPlan?.courseworkNow && data.canBuildSchedule) && <BachelorStatusNotice
        title={normalSemesterBlocked ? 'Bachelor project unavailable this semester' : eligible === false ? 'Bachelor project requirements not yet met' : 'Academic records needed'}
      >{normalSemesterBlocked ? `This student is in semester ${data.normalPlan.currentSemester}. The bachelor project can be taken in semester 8 or 10.` : data.eligibility.reason}</BachelorStatusNotice>}
      {data && eligible === true && <form className="bachelor-project-form" onSubmit={save}>
        <div className="bachelor-term-row">
          <label className="field"><span className="field-label">Project term</span><select value={data.termId || ''} disabled={saving} onChange={event => { setTermId(event.target.value); setMessage('') }}>
            {!data.terms.length && <option value="">No terms available</option>}
            {data.terms.map(term => <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>)}
          </select></label>
          {hasProject && <p><strong>{data.schedule.bachelorProject.outcome === 'passed' ? 'Project passed' : data.schedule.bachelorProject.outcome === 'failed' ? 'Project failed' : 'Project already added'}</strong><br /><span className="field-hint">{termLabel}</span></p>}
        </div>
        {data.schedule && <dl className="bachelor-plan-summary"><div><dt>Core courses</dt><dd>{coreCount}<small> / 2</small></dd></div><div><dt>Humanities</dt><dd>{humanitiesCount}<small> / 2</small></dd></div><div><dt>Accompanying hours</dt><dd>{selected.reduce((total, course) => total + course.creditHours, 0)}<small> extra hours</small></dd></div></dl>}
        {data.projectRestriction && <p className="selection-help" role="status">{data.projectRestriction}</p>}
        {!data.projectRestriction && !data.schedule && <p className="selection-help">{scheduleUrl ? <>Create a draft for this term in <Link to={scheduleUrl}>Build schedule</Link> before adding the project.</> : 'Create a draft for this term in Build schedule before adding the project.'}</p>}
        {!data.projectRestriction && data.schedule && !canEdit && <p className="selection-help">This schedule is read-only. Reopen it before making changes.</p>}
        {canEdit && <>
          {creditIssue && <p className="selection-error" role="alert">{creditIssue}</p>}
          <details className="bachelor-rules"><summary>Accompanying course rules</summary><p className="field-hint">Adding the project keeps this term's saved courses. You may take up to two core courses and two permitted humanities: German courses, Seminar, Introduction to Management and Project Management.</p></details>
          {invalidSelection && <p className="selection-error" role="alert">Some saved courses cannot accompany the project. Review them in {scheduleUrl ? <Link to={scheduleUrl}>Build schedule</Link> : 'Build schedule'} before adding it.</p>}
          {exceedsLimit && <p className="selection-error" role="alert">The draft exceeds the project limit. Keep at most two core courses and two permitted humanities using {scheduleUrl ? <Link to={scheduleUrl}>Build schedule</Link> : 'Build schedule'}.</p>}
          {!hasProject && <div className="bachelor-footer"><p className="field-hint">All courses taken with the project count as extra hours and require approval and payment through the extra-hours process.</p><button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Add bachelor project'}</button></div>}
          {hasProject && <p className="field-hint">The project is included in this term. Accompanying courses require extra-hours approval and payment.</p>}
        </>}
        {scheduleUrl && <Link className="btn btn-secondary bachelor-schedule-link" to={scheduleUrl}>Manage accompanying courses</Link>}
      </form>}
    </div>
  </section>
}
