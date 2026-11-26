import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import SwapTimetable from '../components/SwapTimetable'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm } from '../components/ui'
import { Badge } from '../../../components/ui'
import Icon from '../../../components/Icon'
import { groupForTutorial, placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
function formatDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : 'Not configured'
}

export default function RequestSwapPage() {
  const session = useScheduleSession()
  return <TermSwapForm key={session.termId} {...session} />
}

function TermSwapForm({ studentId, termId, term }) {
  const navigate = useNavigate()
  const [selected, setSelected] = useState([])
  const [reviewing, setReviewing] = useState(false)
  const [previewGroup, setPreviewGroup] = useState(null)
  const [currentScheduleOpen, setCurrentScheduleOpen] = useState(false)
  const currentScheduleId = useId()
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const ready = studentId && termId
  const query = useApiQuery(ready ? `/swap-requests/mine?termId=${termId}` : null)

  if (!ready) return <NeedsTerm />
  if (query.loading && !query.data) return <LoadingBlock label="Loading your swap request" />
  if (query.error?.status === 404) return <EmptyState title="No schedule to swap">You need a processed schedule in {term?.name ?? 'this term'}.</EmptyState>
  if (query.error?.status === 403) return <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  const data = query.data
  if (!data) return null
  const groups = data.eligibleGroups || []
  const canSubmit = !query.loading && !data.term.deadlinePassed && !data.activeRequest && groups.length > 0
  const preview = groups.find(group => group.studyGroup === previewGroup) || groups[0]

  function toggle(group) {
    setSelected(current => current.includes(group) ? current.filter(item => item !== group) : [...current, group])
    setPreviewGroup(group)
  }
  async function submit(event) {
    event.preventDefault()
    if (!reviewing || !canSubmit || submitting || !selected.length) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await api('/swap-requests', { method: 'POST', body: { termId, desiredGroups: selected }, feedback: false })
      navigate('/student/my-swap-requests')
    } catch (error) {
      setSubmitError(error)
      if ([400, 403, 404, 409].includes(error.status)) {
        setReviewing(false)
        setSelected([])
        setPreviewGroup(null)
        query.reload()
      }
    } finally { setSubmitting(false) }
  }

  return <div className="swap-request-page">
    {submitError && <ErrorNotice error={submitError} />}
    {data.activeRequest && <div className="swap-callout swap-callout--active-request" role="status">
      <span className="swap-callout-icon"><Icon name="info" /></span>
      <div><strong>Your request is open</strong><p>Tutorial {data.activeRequest.currentGroup} → {data.activeRequest.desiredGroups.map(group => `Tutorial ${group}`).join(', ')}</p>
        <p className="swap-request-limit-note">You cannot submit another request while this one is open. To change your selection, withdraw it first.</p>
      </div>
      <Link className="btn btn-secondary btn-sm" to="/student/my-swap-requests">Manage request<Icon name="chevron-right" /></Link>
    </div>}
    <div className="swap-context">
      <div className="swap-context-primary"><span className="swap-callout-icon"><Icon name="calendar" /></span>
        <div><span className="swap-eyebrow">Your current schedule</span><strong>{placementLabel(data.currentGroup)}</strong></div>
        <button type="button" className="swap-text-button" aria-expanded={currentScheduleOpen} aria-controls={currentScheduleId}
          onClick={() => setCurrentScheduleOpen(open => !open)}>{currentScheduleOpen ? 'Hide my schedule' : 'View my schedule'}<Icon name={currentScheduleOpen ? 'close' : 'chevron-right'} /></button>
      </div>
      <div className="swap-deadline"><Icon name="clock" /><div><Badge tone={data.term.deadlinePassed ? 'neutral' : 'success'}>{data.term.deadlinePassed ? 'Requests closed' : 'Requests open'}</Badge>
        <p>{data.term.deadlinePassed ? 'Closed' : 'Apply by'} {formatDate(data.term.scheduleSwapDeadline)}</p></div></div>
    </div>
    <section className="swap-preview swap-current-preview" id={currentScheduleId} hidden={!currentScheduleOpen} aria-label="Your current schedule">
      <header className="swap-section-heading"><div><span className="swap-eyebrow">Your current timetable</span><h2>{placementLabel(data.currentGroup)}</h2></div><Badge tone="neutral">Current schedule</Badge></header>
      <SwapTimetable sessions={data.currentSchedule.sessions} daysOff={data.currentSchedule.daysOff} />
    </section>
    <div className="swap-course-strip"><span>Matching subjects</span>{data.courseCodes.map(code => <span className="swap-course-code" key={code}>{code}</span>)}</div>
    {groups.length > 0 ? <div className="swap-selection-layout">
      <section className="swap-picker" aria-label="Choose destination tutorials">
        <header className="swap-section-heading"><div><span className="swap-eyebrow">{data.activeRequest || data.term.deadlinePassed ? 'Timetable comparison' : reviewing ? 'Step 2 of 2' : 'Step 1 of 2'}</span><h2>{data.activeRequest || data.term.deadlinePassed ? 'Matching tutorials' : reviewing ? 'Review your selection' : 'Choose tutorials'}</h2></div><span className="swap-count">{reviewing ? selected.length : groups.length}</span></header>
        {reviewing && canSubmit ? <form className="swap-review-form" onSubmit={submit}>
          <p className="swap-muted">You are happy to move into any of these tutorials.</p>
          <ul className="swap-review-selection">{selected.map(group => <li key={group}><Icon name="check" />{placementLabel(group)}</li>)}</ul>
          <p className="swap-inline-note"><Icon name="info" />Your subjects stay the same. A matching student must accept your request.</p>
          <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit swap request'}<Icon name="swap" /></button>
          <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => setReviewing(false)}>Change selection</button>
        </form> : <>
          <p className="swap-picker-hint">{canSubmit ? 'Select one or more. Preview before choosing.' : 'Compare matching timetables below.'}</p>
          <div className="swap-destinations">{groups.map(group => {
            const isPreview = preview?.studyGroup === group.studyGroup
            const checked = selected.includes(group.studyGroup)
            return <div key={group.studyGroup} className={`swap-destination${checked ? ' is-selected' : ''}${isPreview ? ' is-preview' : ''}`}>
              <label>
                {canSubmit && <input type="checkbox" checked={checked} onChange={() => toggle(group.studyGroup)} />}
                <span><strong>Tutorial {group.studyGroup}</strong><small>Lecture group {groupForTutorial(group.studyGroup)}</small></span>
              </label>
              <button type="button" className="swap-preview-button" aria-label={`Preview tutorial ${group.studyGroup}`} aria-pressed={isPreview} onClick={() => setPreviewGroup(group.studyGroup)}><Icon name="chevron-right" /></button>
            </div>
          })}</div>
          {canSubmit && <div className="swap-picker-footer"><span aria-live="polite">{selected.length ? `${selected.length} selected` : 'No tutorials selected'}</span>
            <button type="button" className="btn btn-primary" disabled={!selected.length} onClick={() => { setSubmitError(null); setReviewing(true) }}>Review selection<Icon name="chevron-right" /></button>
          </div>}
        </>}
      </section>
      <section className="swap-preview" aria-label="Schedule preview">
        <header className="swap-section-heading"><div><span className="swap-eyebrow">Destination preview</span><h2>{placementLabel(preview.studyGroup)}</h2></div>
          <Badge tone={groupForTutorial(preview.studyGroup) === groupForTutorial(data.currentGroup) ? 'neutral' : 'info'}>{groupForTutorial(preview.studyGroup) === groupForTutorial(data.currentGroup) ? 'Same lectures' : 'Different lectures'}</Badge>
        </header>
        <SwapTimetable key={preview.studyGroup} sessions={preview.sessions} daysOff={preview.daysOff} />
      </section>
    </div> : <EmptyState title={data.term.deadlinePassed ? 'Swaps are closed for this term' : 'No matching tutorials'}>
      {data.term.deadlinePassed ? 'Choose another term or view your past requests.' : 'No other tutorial has exactly your subjects.'}
    </EmptyState>}
  </div>
}
