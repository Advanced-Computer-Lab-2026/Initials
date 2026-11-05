import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import MandatoryCourseSelection from './MandatoryCourseSelection'
import EligibleCourseList from './EligibleCourseList'
import './AdvisingDraftCard.css'
import { focusError, readableError } from './selectionFeedback'

export default function AdvisingDraftCard({ studentId, onViewPreferences }) {
  const [data, setData] = useState(null)
  const [termId, setTermId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [mandatoryVersion, setMandatoryVersion] = useState(0)
  const [optionalVersion, setOptionalVersion] = useState(0)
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
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Could not load the draft.')
        if (controller.signal.aborted) return
        setData(body)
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
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Could not create the draft.')
      setMessage({ termId: String(data.termId), text: body.message })
      setData(current => ({ ...current, schedule: body.schedule }))
      const term = data.terms.find(term => String(term._id) === String(data.termId))
      announce(term, true)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }

  return <section className="advising-workflow-section" aria-labelledby="advising-draft-title">
    <div className="panel-header"><div><h2 id="advising-draft-title">Advising schedule</h2></div>{data?.schedule && <Badge plain>{data.schedule.status === 'Draft' ? 'Draft exists' : 'Schedule processed'}</Badge>}</div>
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
          <p className="field-hint draft-summary">{data.schedule ? (data.schedule.status === 'Draft' ? `${data.schedule.courses.length} courses saved · ${data.schedule.totalCreditHours} credit hours` : 'This schedule is processed. Reopen it before editing.') : 'Create a draft to start selecting courses.'}</p>
          <div className="draft-actions">{!data.schedule && <button className="btn btn-primary" type="submit" disabled={!data.termId || saving}>{saving ? 'Creating draft...' : 'Create draft'}</button>}
          <button type="button" className="btn btn-secondary btn-sm" onClick={onViewPreferences}>Review preferences</button>
          {data.schedule && <a className="draft-schedule-link" href="#student-weekly-schedule">View weekly schedule <span aria-hidden="true">↗</span></a>}</div>
        </>}
      </form>
    </div>
    {data?.schedule?.status === 'Draft' && <div className="panel-body"><MandatoryCourseSelection key={`${studentId}-${data.termId}-${reload}-${optionalVersion}`} studentId={studentId} termId={data.termId} onSaved={schedule => {
      setData(current => ({ ...current, schedule }))
      setMandatoryVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
    {data?.termId && <div className="panel-body"><EligibleCourseList key={`eligible-${studentId}-${data.termId}-${reload}-${mandatoryVersion}`} studentId={studentId} termId={data.termId} onChanged={schedule => {
      setData(current => ({ ...current, schedule }))
      setOptionalVersion(value => value + 1)
      announce(data.terms.find(term => String(term._id) === String(data.termId)), true)
    }} /></div>}
  </section>
}
