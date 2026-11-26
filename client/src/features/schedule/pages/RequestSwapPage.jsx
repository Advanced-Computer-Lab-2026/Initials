import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm, buttonPrimary } from '../components/ui'
import { Badge } from '../../../components/ui'
import { groupForTutorial, placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

function ActiveRequest({ request }) {
  return (
    <section aria-label="Your active swap request">
      <div className="panel-body space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Swap request submitted</h2>
          <Badge tone="warning">{request.status}</Badge>
        </div>
        <p><strong>{placementLabel(request.currentGroup)}</strong> to {request.desiredGroups.map(group => `Tutorial ${group}`).join(', ')}</p>
        <p className="text-sm text-muted">{request.term.name} &middot; Submitted {formatDate(request.submittedAt)}</p>
        <Link to="/student/my-swap-requests" className="btn btn-secondary btn-sm">View my request</Link>
      </div>
    </section>
  )
}

// Req 35: submit a whole-schedule swap request by choosing one or more desired groups.
export default function RequestSwapPage() {
  const session = useScheduleSession()
  return <TermSwapForm key={session.termId} {...session} />
}

function TermSwapForm({ studentId, termId, term }) {
  const navigate = useNavigate()
  const [selected, setSelected] = useState([])
  const [reviewing, setReviewing] = useState(false)
  const [previewGroup, setPreviewGroup] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  const ready = studentId && termId
  const query = useApiQuery(ready ? `/swap-requests/mine?termId=${termId}` : null)

  if (!ready) return <NeedsTerm />
  if (query.loading && !query.data) return <LoadingBlock label="Loading your swap request" />

  if (query.error?.status === 404) {
    return (
      <>

        <EmptyState title="No schedule to swap">
          You need a processed schedule in {term?.name ?? 'this term'} before you can request a swap.
        </EmptyState>
      </>
    )
  }
  if (query.error?.status === 403) {
    return (
      <>

        <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
      </>
    )
  }
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />

  const data = query.data
  if (!data) return null

  const groups = data.eligibleGroups
  const browseOnly = data.term.deadlinePassed || Boolean(data.activeRequest)
  const TutorialList = browseOnly ? 'details' : 'section'
  const canSubmit = !data.term.deadlinePassed && !data.activeRequest && groups.length > 0

  function toggle(group) {
    setSelected((current) => (current.includes(group) ? current.filter((item) => item !== group) : [...current, group]))
  }

  async function submit(event) {
    event.preventDefault()
    if (!reviewing || !canSubmit || submitting || selected.length === 0) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await api('/swap-requests', { method: 'POST', body: { termId, desiredGroups: selected } })
      navigate('/student/my-swap-requests')
    } catch (error) {
      setSubmitError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="panel mx-auto w-full max-w-5xl divide-y divide-line">
      {data.activeRequest && <ActiveRequest request={data.activeRequest} />}
      <section aria-label="Your tutorial and swap deadline">
        <div className="panel-body flex flex-wrap items-start gap-x-8 gap-y-2">
          <div>
            <p className="text-sm text-muted">Your current tutorial</p>
            <h2 className="font-semibold">{placementLabel(data.currentGroup)}</h2>
          </div>
          <div>
            <Badge tone={data.term.deadlinePassed ? 'neutral' : 'success'}>
              {data.term.deadlinePassed ? 'Requests closed' : 'Accepting requests'}
            </Badge>
            <p className="mt-1 text-sm text-muted">{data.term.deadlinePassed ? 'Closed' : 'Apply by'} {formatDate(data.term.scheduleSwapDeadline)}</p>
          </div>
        </div>
        <details className="px-4 pb-3">
          <summary className="cursor-pointer text-sm font-semibold text-brand">View my timetable</summary>
          <DaysOffSummary daysOff={data.currentSchedule.daysOff} />
          <WeeklySchedule sessions={data.currentSchedule.sessions} />
        </details>
      </section>


      {data.term.deadlinePassed && <p className="px-4 py-2 text-sm text-muted">
        You can still compare tutorials or <Link to="/student/my-swap-requests" className="font-semibold text-brand underline">view your past requests</Link>.
      </p>}
        {groups.length > 0 && (!reviewing || browseOnly) && (
          <TutorialList>
            {browseOnly && <summary className="cursor-pointer px-4 py-3 font-semibold">Compare matching tutorials ({groups.length})</summary>}

            {canSubmit && <div className="panel-header"><h2>1. Choose tutorials</h2></div>}
            <div className="panel-body">
              <p className="mb-2 text-sm text-muted">{canSubmit && 'Select one or more tutorials. '}Matching courses: {data.courseCodes.join(', ')}.</p>
              {groups.map(group => (
                <div key={group.studyGroup} className="border-t border-line py-2">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2">
                      {canSubmit && <input type="checkbox" className="accent-brand" checked={selected.includes(group.studyGroup)} onChange={() => toggle(group.studyGroup)} />}
                      <strong>{placementLabel(group.studyGroup)}</strong>
                    </label>
                    <button type="button" className="btn btn-secondary btn-sm" aria-expanded={previewGroup === group.studyGroup}
                      onClick={() => setPreviewGroup(previewGroup === group.studyGroup ? null : group.studyGroup)}>
                      {previewGroup === group.studyGroup ? 'Hide timetable' : 'View timetable'}
                    </button>
                  </div>
                  {previewGroup === group.studyGroup && <div className="mt-3 space-y-2">
                    <p>{groupForTutorial(group.studyGroup) === groupForTutorial(data.currentGroup) ? 'Same lecture group' : 'Different lecture group'}</p>
                    <DaysOffSummary daysOff={group.daysOff} />
                    <WeeklySchedule sessions={group.sessions} />
                  </div>}
                </div>
              ))}
              {canSubmit && <button type="button" className={buttonPrimary} disabled={!selected.length}
                onClick={() => { setSubmitError(null); setReviewing(true) }}>
                Review selection
              </button>}
            </div>
          </TutorialList>
        )}

        {reviewing && canSubmit && <form className="panel-body space-y-3" onSubmit={submit}>
          <h2 className="font-semibold">2. Review your request</h2>
          <dl className="space-y-1 text-sm">
            <dt className="text-muted">Tutorials you would switch to</dt>
            {selected.map(group => <dd key={group} className="font-semibold">{placementLabel(group)}</dd>)}
          </dl>
          {submitError && <ErrorNotice error={submitError} />}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => setReviewing(false)}>Change selection</button>
            <button type="submit" className={buttonPrimary} disabled={submitting}>{submitting ? 'Submitting...' : 'Submit swap request'}</button>
          </div>
        </form>}

        {!data.activeRequest && !data.term.deadlinePassed && groups.length === 0 && (
          <EmptyState title="No tutorial matches your courses">
            No other tutorial this term has exactly your courses, so a whole-schedule swap isn't possible right now.
          </EmptyState>
        )}


    </div>
  )
}
