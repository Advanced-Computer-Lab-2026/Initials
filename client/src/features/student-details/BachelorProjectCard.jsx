import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import './BachelorProjectCard.css'
import { creditLimitMessage, focusError, readableError } from './selectionFeedback'

export default function BachelorProjectCard({ studentId, onSaved }) {
  const [data, setData] = useState(null)
  const [termId, setTermId] = useState('')
  const [includeProject, setIncludeProject] = useState(false)
  const [offeringIds, setOfferingIds] = useState([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const errorRef = useRef(null)
  function reportError(message) { setError(message); focusError(errorRef) }

  useEffect(() => {
    function refresh(event) {
      if (event.detail.studentId !== studentId || event.detail.source !== 'draft') return
      // The project form only supports Winter and Spring; summer drafts remain independent.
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
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Could not load the bachelor project.')
        if (controller.signal.aborted) return
        setData(body)
        setIncludeProject(Boolean(body.schedule?.bachelorProject?.season))
        setOfferingIds((body.schedule?.courses || []).map(course => String(course.courseOffering)))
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
  }, [studentId, termId, reload])

  async function save(event) {
    event.preventDefault()
    if (!includeProject) return
    if (creditIssue) return reportError(creditIssue)
    if (exceedsLimit) return reportError('Choose at most two core courses and two humanities, four courses total.')
    if (invalidSelection) return reportError('Remove unavailable optional courses before saving.')
    if (hasOptional && missingMandatory.length) return reportError('Select and save the required courses above before adding optional courses.')
    setSaving(true); setError(''); setMessage('')
    try {
      const response = await fetch(`${API_BASE_URL}/bachelor-projects/${studentId}`, {
        method: 'PUT', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ termId: data.termId, offeringIds }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Could not save the bachelor project.')
      setMessage(`Bachelor project and ${offeringIds.length} accompanying course${offeringIds.length === 1 ? '' : 's'} saved to ${termLabel}.`)
      setReload(value => value + 1)
      window.dispatchEvent(new CustomEvent('bachelor-schedule-changed', {
        detail: { studentId, source: 'bachelor', saved: true, term: { id: term._id, name: termLabel } },
      }))
      onSaved()
    } catch (err) { reportError(readableError(err)) }
    finally { setSaving(false) }
  }

  function toggleOffering(id) {
    if ((data.mandatoryOfferingIds || []).includes(id) || (data.lockedMandatoryOfferingIds || []).includes(id)) return
    setError(''); setMessage('')
    setOfferingIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }

  const hasProject = Boolean(data?.schedule?.bachelorProject?.season)
  const eligible = data?.eligibility.eligible
  const canEdit = eligible === true && ['Not Started', 'Draft', 'Reopened'].includes(data.scheduleStatus) && data.schedule?.status === 'Draft'
  const term = data?.terms.find(term => String(term._id) === String(data.termId))
  const termLabel = term ? `${term.season} ${term.academicYear}` : 'the selected term'
  const selected = data?.offerings.filter(offering => offeringIds.includes(offering.id)) || []
  const unavailableIds = offeringIds.filter(id => !selected.some(offering => offering.id === id))
  const creditIssue = creditLimitMessage(selected.map(course => ({ id: course.courseId, creditHours: course.creditHours })), data?.allowedHours, data?.creditApprovals || [], data?.extraHoursAllowed)
  const hours = selected.reduce((total, offering) => total + offering.creditHours, 0)
  const coreCount = selected.filter(offering => offering.category === 'core').length
  const humanitiesCount = selected.filter(offering => offering.category === 'humanities').length
  const exceedsLimit = offeringIds.length > 4 || coreCount > 2 || humanitiesCount > 2
  const missingMandatory = (data?.mandatoryOfferingIds || []).filter(id => !offeringIds.includes(id))
  const hasOptional = offeringIds.some(id => !(data?.mandatoryOfferingIds || []).includes(id))
  const invalidSelection = unavailableIds.length > 0 || selected.some(offering => offering.unavailableReason) || (offeringIds.length > 0 && !data?.extraHoursAllowed)
  const savedIds = (data?.schedule?.courses || []).map(course => String(course.courseOffering))
  const changed = includeProject && (!hasProject || offeringIds.length !== savedIds.length || offeringIds.some(id => !savedIds.includes(id)))
  const matchesSearch = offering => `${offering.code} ${offering.name}`.toLowerCase().includes(search.trim().toLowerCase())
  const available = data?.offerings.filter(offering => !offering.unavailableReason && matchesSearch(offering)) || []
  const unavailable = data?.offerings.filter(offering => offering.unavailableReason && matchesSearch(offering)) || []

  function renderCourse(offering) {
    const checked = offeringIds.includes(offering.id)
    const required = (data.mandatoryOfferingIds || []).includes(offering.id) || (data.lockedMandatoryOfferingIds || []).includes(offering.id)
    let reason = offering.unavailableReason
    if (!reason && !checked) {
      if (missingMandatory.length && !(data.mandatoryOfferingIds || []).includes(offering.id)) reason = 'Select the available mandatory courses first.'
      else if (!data.extraHoursAllowed) reason = 'Extra hours are not permitted for this student.'
      else if (offeringIds.length >= 4) reason = 'Four courses selected. Remove one to choose another.'
      else if (offering.category === 'core' && coreCount >= 2) reason = 'Two core courses selected. Remove one to choose another.'
      else if (offering.category === 'humanities' && humanitiesCount >= 2) reason = 'Two humanities selected. Remove one to choose another.'
    }
    if (required) reason = checked ? 'Required course - managed in Required courses above.' : 'Select this course in Required courses above.'
    return <label key={offering.id} className={`bachelor-course${checked ? ' bachelor-course-selected' : ''}`}>
      <input type="checkbox" checked={checked} disabled={required || !canEdit || !includeProject || saving || (!checked && Boolean(reason))} onChange={() => toggleOffering(offering.id)} />
      <span className="bachelor-course-text"><strong>{offering.name}</strong><span>{offering.code} - {offering.creditHours} credit hours</span>{reason && <small>{reason}</small>}</span>
      {required && <Badge plain>Required</Badge>}
    </label>
  }

  return <section className="panel bachelor-panel" aria-labelledby="bachelor-title">
    <div className="panel-header"><h2 id="bachelor-title">Bachelor project</h2>{data && <Badge tone={eligible === true ? 'success' : 'warning'}>{eligible === true ? (hasProject ? 'Added to draft' : 'Eligible') : eligible === false ? 'Not eligible' : 'Academic records needed'}</Badge>}</div>
    <div className="panel-body stack">
      {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
      {message && <Notice tone="success">{message}</Notice>}
      {!data && !error && <Loading label="Loading bachelor project..." />}
      {data && eligible !== true && <div className="bachelor-blocked" role="status"><strong>{eligible === false ? 'This student cannot take the bachelor project yet.' : 'Eligibility cannot be checked until the academic records are complete.'}</strong><p>{data.eligibility.reason}</p><p className="field-hint">You can still create a draft and select required courses above.</p></div>}
      {data && eligible === true && <form className="stack" onSubmit={save}>
        <div className="bachelor-term-row">
          <label className="field"><span className="field-label">Project term</span><select value={data.termId || ''} disabled={saving} onChange={event => { setTermId(event.target.value); setMessage(''); setSearch('') }}>
            {!data.terms.length && <option value="">No terms available</option>}
            {data.terms.map(term => <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>)}
          </select></label>
          {hasProject ? <p><strong>Project already added</strong><br /><span className="field-hint">{termLabel}</span></p> : <label className="bachelor-project-choice"><input type="checkbox" checked={includeProject} disabled={!canEdit || saving} onChange={event => { setIncludeProject(event.target.checked); setMessage('') }} /><span>Add the bachelor project to this draft</span></label>}
        </div>
        {!data.schedule && <p className="selection-help">Create a draft for this term above before adding the project.</p>}
        {data.schedule && !canEdit && <p className="selection-help">This schedule is read-only. Reopen it before making changes.</p>}
        {canEdit && <>
          <div className="selection-feedback" aria-live="polite"><div className="bachelor-counts"><span><strong>{coreCount}/2</strong> Core courses</span><span><strong>{humanitiesCount}/2</strong> Humanities</span><span><strong>{hours}</strong> Selected hours</span><span><strong>{data.allowedHours ?? '-'}</strong> Standard allowance</span></div>{creditIssue && <p className="selection-error" role="alert">{creditIssue}</p>}</div>
          <div><h3>Courses with the project</h3><p className="field-hint">Up to two core courses and two humanities. Required courses stay selected; change them in <a href="#mandatory-selection-title">Required courses</a>.</p></div>
          {!includeProject && <p className="selection-help">Tick "Add the bachelor project" to choose accompanying courses.</p>}
          {missingMandatory.length > 0 && <p className="selection-help">Select and save {missingMandatory.length} required course(s) above before choosing optional courses here.</p>}
          {!data.extraHoursAllowed && <p className="selection-help">This student cannot receive extra hours. Only the project can be added.</p>}
          <label className="field"><span className="field-label">Find a course</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Course name or code" /></label>
          <div className="bachelor-course-groups">{[['core', 'Core courses'], ['humanities', 'Humanities']].map(([category, title]) => <div key={category}><h4>{title}</h4>{available.filter(course => course.category === category).map(renderCourse)}{!available.some(course => course.category === category) && <p className="field-hint">No available courses{search ? ' match your search' : ' in this term'}.</p>}</div>)}</div>
          {unavailable.length > 0 && <details className="bachelor-unavailable"><summary>Unavailable courses ({unavailable.length})</summary>{unavailable.map(renderCourse)}</details>}
          {unavailableIds.map(id => <div key={id} className="selection-help">{(data.lockedMandatoryOfferingIds || []).includes(id) ? 'A required course is no longer available. Resolve it in Required courses above; it cannot be removed here.' : <>A saved optional course is no longer available. <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleOffering(id)} disabled={saving}>Remove unavailable course</button></>}</div>)}
          {exceedsLimit && <p className="selection-error" role="alert">Choose at most two core courses and two humanities, four courses total.</p>}
          <div className="bachelor-footer"><p className="field-hint">Accompanying courses require extra-hours approval and a payment choice before the schedule is processed.</p><button className="btn btn-primary" type="submit" disabled={!includeProject || saving || !changed}>{saving ? 'Saving...' : hasProject ? 'Save course changes' : 'Add project and save draft'}</button></div>
          {hasProject && !changed && <p className="field-hint">Your saved selection is up to date.</p>}
        </>}
      </form>}
    </div>
  </section>
}
