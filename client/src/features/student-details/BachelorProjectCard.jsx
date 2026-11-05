import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import './BachelorProjectCard.css'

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
          detail: { studentId, term: { id: term._id, name: `${term.season} ${term.academicYear}` } },
        }))
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message)
      }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, reload])

  async function save(event) {
    event.preventDefault()
    if (!includeProject) return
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
      onSaved()
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  function toggleOffering(id) {
    setMessage('')
    setOfferingIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }

  const hasProject = Boolean(data?.schedule?.bachelorProject?.season)
  const eligible = data?.eligibility.eligible
  const canEdit = eligible === true && ['Not Started', 'Draft', 'Reopened'].includes(data.scheduleStatus) && (!data.schedule || data.schedule.status === 'Draft')
  const term = data?.terms.find(term => String(term._id) === String(data.termId))
  const termLabel = term ? `${term.season} ${term.academicYear}` : 'the selected term'
  const selected = data?.offerings.filter(offering => offeringIds.includes(offering.id)) || []
  const unavailableIds = offeringIds.filter(id => !selected.some(offering => offering.id === id))
  const hours = selected.reduce((total, offering) => total + offering.creditHours, 0)
  const coreCount = selected.filter(offering => offering.category === 'core').length
  const humanitiesCount = selected.filter(offering => offering.category === 'humanities').length
  const exceedsLimit = offeringIds.length > 4 || coreCount > 2 || humanitiesCount > 2
  const invalidSelection = unavailableIds.length > 0 || selected.some(offering => offering.unavailableReason) || (offeringIds.length > 0 && !data?.extraHoursAllowed)
  const savedIds = (data?.schedule?.courses || []).map(course => String(course.courseOffering))
  const changed = includeProject && (!hasProject || offeringIds.length !== savedIds.length || offeringIds.some(id => !savedIds.includes(id)))
  const matchesSearch = offering => `${offering.code} ${offering.name}`.toLowerCase().includes(search.trim().toLowerCase())
  const available = data?.offerings.filter(offering => !offering.unavailableReason && matchesSearch(offering)) || []
  const unavailable = data?.offerings.filter(offering => offering.unavailableReason && matchesSearch(offering)) || []

  function renderCourse(offering) {
    const checked = offeringIds.includes(offering.id)
    let reason = offering.unavailableReason
    if (!reason && !checked) {
      if (!data.extraHoursAllowed) reason = 'Extra hours are not permitted for this student.'
      else if (offeringIds.length >= 4) reason = 'Four courses selected. Remove one to choose another.'
      else if (offering.category === 'core' && coreCount >= 2) reason = 'Two core courses selected. Remove one to choose another.'
      else if (offering.category === 'humanities' && humanitiesCount >= 2) reason = 'Two humanities selected. Remove one to choose another.'
    }
    return <label key={offering.id} className={`bachelor-course${checked ? ' bachelor-course-selected' : ''}`}>
      <input type="checkbox" checked={checked} disabled={!canEdit || !includeProject || saving || (!checked && Boolean(reason))} onChange={() => toggleOffering(offering.id)} />
      <span className="bachelor-course-text"><strong>{offering.name}</strong><span>{offering.code} - {offering.creditHours} credit hours</span>{reason && <small>{reason}</small>}</span>
      {checked && <span className="bachelor-selected-label">Selected</span>}
    </label>
  }

  return <section className="panel bachelor-panel" aria-labelledby="bachelor-title">
    <div className="panel-header">
      <div><h2 id="bachelor-title">Bachelor project</h2><p>Add the project and optional courses to one term's draft schedule.</p></div>
      {data && <Badge tone={hasProject ? 'success' : 'neutral'}>{hasProject ? 'Project saved in this term' : 'Project not added'}</Badge>}
    </div>
    <div className="panel-body stack">
      {error && <ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} />}
      {message && <Notice tone="success" title="Draft saved">{message} The weekly schedule below now reflects this draft.</Notice>}
      {!data && !error && <Loading label="Loading bachelor project..." />}
      {data && <>
        <div className="bachelor-eligibility">
          <Badge tone={eligible === true ? 'success' : 'warning'}>{eligible === true ? 'Eligible for the project' : eligible === false ? 'Not eligible yet' : 'Academic records needed'}</Badge>
          <p>{data.eligibility.reason}</p>
        </div>
        {eligible === true && !canEdit && <Notice title="This schedule is read-only">The schedule must be reopened before its project or courses can be changed.</Notice>}
        <form className="bachelor-layout" onSubmit={save}>
          <div className="bachelor-main">
            <section className="bachelor-section" aria-labelledby="bachelor-term-title">
              <h3 id="bachelor-term-title">1. Choose the project term</h3>
              <label className="field"><span className="field-label">Winter or Spring</span>
                <select value={data.termId || ''} disabled={saving} onChange={event => { setTermId(event.target.value); setMessage(''); setSearch('') }}>
                  {data.terms.length === 0 && <option value="">No Winter or Spring terms available</option>}
                  {data.terms.map(term => <option key={term._id} value={term._id}>{term.season} {term.academicYear}{term.isCurrent ? ' (current term)' : ''}</option>)}
                </select>
              </label>
              <p className="field-hint">Each term has its own draft. Switching terms discards unsaved selections. Choosing a term alone does not add a project.</p>
            </section>

            <section className="bachelor-section" aria-labelledby="bachelor-include-title">
              <h3 id="bachelor-include-title">2. Include the bachelor project</h3>
              {hasProject ? <div className="bachelor-saved-project"><strong>Bachelor project is already in this draft</strong><p>{termLabel}. You can update its accompanying courses below.</p></div>
                : <label className="bachelor-project-choice">
                  <input type="checkbox" checked={includeProject} disabled={!canEdit || saving || !data.termId} onChange={event => { setIncludeProject(event.target.checked); setMessage('') }} />
                  <span><strong>Add the bachelor project in {termLabel}</strong><small>The project will be added when you save this draft.</small></span>
                </label>}
            </section>

            <section className="bachelor-section" aria-labelledby="bachelor-courses-title">
              <div className="bachelor-section-heading"><h3 id="bachelor-courses-title">3. Choose optional accompanying courses</h3><Badge plain>Up to 4 total</Badge></div>
              <p className="field-hint">You can take the project on its own, or add up to 2 core courses and 2 humanities. These courses all count as extra hours.</p>
              <p className="field-hint">Permitted humanities: German, Seminar, Introduction to Management and Project Management.</p>
              {!includeProject && <Notice>Select the project in step 2 to choose accompanying courses.</Notice>}
              {!data.extraHoursAllowed && <Notice title="Project only">Accompanying courses cannot be added while the student is on probation or their GPA is missing.</Notice>}
              <label className="field"><span className="field-label">Find a course in {termLabel}</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by course name or code" /></label>
              <div className="bachelor-course-groups">
                {[['core', 'Core courses', coreCount], ['humanities', 'Humanities', humanitiesCount]].map(([category, title, count]) => <fieldset key={category} className="bachelor-course-group">
                  <legend>{title} <span>{count} / 2 selected</span></legend>
                  {available.filter(offering => offering.category === category).map(renderCourse)}
                  {!available.some(offering => offering.category === category) && <p className="bachelor-empty">{search ? 'No available courses match your search.' : 'No available courses in this category for this term.'}</p>}
                </fieldset>)}
              </div>
              {unavailable.length > 0 && <details className="bachelor-unavailable"><summary>Unavailable courses ({unavailable.length}) - see why</summary><div className="stack">{unavailable.map(renderCourse)}</div></details>}
              {data.offerings.length === 0 && <Notice>No permitted courses have published offerings in this term. You can still save the project on its own.</Notice>}
            </section>
          </div>

          <aside className="bachelor-summary" aria-labelledby="bachelor-summary-title">
            <div className="bachelor-section-heading"><h3 id="bachelor-summary-title">Draft preview</h3><Badge tone={changed ? 'warning' : 'neutral'}>{changed ? 'Unsaved changes' : hasProject ? 'Saved' : 'Not saved'}</Badge></div>
            <p className="bachelor-summary-term">{termLabel}</p>
            <div className="bachelor-summary-project"><strong>Bachelor project</strong><span>{includeProject ? 'Included' : 'Not selected'}</span></div>
            <div className="bachelor-counts" aria-live="polite"><span><strong>{coreCount}/2</strong> Core</span><span><strong>{humanitiesCount}/2</strong> Humanities</span><span><strong>{hours}</strong> Extra hours</span></div>
            {selected.length > 0 ? <ul className="bachelor-selected-courses">{selected.map(offering => <li key={offering.id}><span><strong>{offering.code}</strong><small>{offering.name}</small></span><button type="button" className="btn btn-secondary btn-sm" disabled={!canEdit || saving} onClick={() => toggleOffering(offering.id)} aria-label={`Remove ${offering.name}`}>Remove</button></li>)}</ul>
              : <p className="field-hint">No accompanying courses selected. The project can be taken on its own.</p>}
            {unavailableIds.map(id => <div key={id} className="bachelor-stale-course"><span>A saved course is no longer offered in this list.</span><button type="button" className="btn btn-secondary btn-sm" disabled={!canEdit || saving} onClick={() => toggleOffering(id)}>Remove unavailable course</button></div>)}
            {hours > 0 && <p className="field-hint">All {hours} accompanying credit hours require extra-hours approval and a payment choice before processing.</p>}
            {hasProject && <dl className="bachelor-saved-status"><div><dt>Saved approval status</dt><dd>{data.schedule.extraHours?.approvalStatus || 'Not Required'}</dd></div><div><dt>Saved payment status</dt><dd>{data.schedule.extraHours?.paymentStatus || 'Not Required'}</dd></div></dl>}
            {exceedsLimit && <Notice tone="error">Select no more than 2 core courses and 2 humanities, 4 courses total.</Notice>}
            {invalidSelection && <Notice tone="error">Remove unavailable courses before saving.</Notice>}
            <button type="submit" className="btn btn-primary" disabled={!canEdit || !includeProject || !data.termId || saving || exceedsLimit || invalidSelection || !changed}>
              {saving ? 'Saving draft...' : hasProject ? 'Save course changes' : 'Add project and save draft'}
            </button>
            {!includeProject && <p className="field-hint">Select the project in step 2 to enable saving.</p>}
            <p className="field-hint">Saving updates this term's draft and weekly schedule. It does not process or publish the schedule. New courses still need lecture, tutorial and lab assignments.</p>
          </aside>
        </form>
      </>}
    </div>
  </section>
}
