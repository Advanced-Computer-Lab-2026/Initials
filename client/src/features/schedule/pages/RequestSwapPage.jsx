import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm, Notice, PageHeader, buttonPrimary } from '../components/ui'
import { Badge } from '../../../components/ui'
import { placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

function ActiveRequest({ request }) {
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-4" aria-label="Your active swap request">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">Your swap request</h2>
        <Badge tone="success">{request.status}</Badge>
      </div>
      <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-y-1 text-sm">
        <dt className="text-muted">Term</dt>
        <dd className="font-medium">{request.term.name}</dd>
        <dt className="text-muted">From</dt>
        <dd className="font-medium">{placementLabel(request.currentGroup)}</dd>
        <dt className="text-muted">Desired groups</dt>
        <dd className="font-medium">{request.desiredGroups.map((group) => `Tutorial ${group}`).join(', ')}</dd>
        <dt className="text-muted">Submitted</dt>
        <dd className="font-medium">{formatDate(request.submittedAt)}</dd>
      </dl>
      <p className="text-sm text-muted">
        You can only have one active swap request at a time. To make a different one, withdraw this one in{' '}
        <Link to="/student/my-swap-requests" className="font-medium text-brand underline">My swap requests</Link>.
      </p>
    </section>
  )
}

// Req 35: submit a whole-schedule swap request by choosing one or more desired groups.
export default function RequestSwapPage() {
  const { studentId, termId, term } = useScheduleSession()
  const [selected, setSelected] = useState([])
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
        <PageHeader title="Request a swap" />
        <EmptyState title="No schedule to swap">
          You need a processed schedule in {term?.name ?? 'this term'} before you can request a swap.
        </EmptyState>
      </>
    )
  }
  if (query.error?.status === 403) {
    return (
      <>
        <PageHeader title="Request a swap" />
        <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
      </>
    )
  }
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />

  const data = query.data
  if (!data) return null

  const groups = data.eligibleGroups
  const preview = groups.find((group) => group.studyGroup === previewGroup) ?? null
  const canSubmit = !data.term.deadlinePassed && !data.activeRequest && groups.length > 0

  function toggle(group) {
    setSelected((current) => (current.includes(group) ? current.filter((item) => item !== group) : [...current, group]))
  }

  async function submit(event) {
    event.preventDefault()
    if (selected.length === 0) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      await api('/swap-requests', { method: 'POST', body: { termId, desiredGroups: selected } })
      setSelected([])
      query.reload()
    } catch (error) {
      setSubmitError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Request a swap"
        description={`Ask to swap your whole schedule in ${data.term.name} for another tutorial with exactly your courses: ${data.courseCodes.join(', ')}.`}
      />

      <div className="space-y-5">
        <Notice tone={data.term.deadlinePassed ? 'error' : 'info'} title={data.term.deadlinePassed ? 'The swap deadline has passed' : 'Swap deadline'}>
          {data.term.deadlinePassed
            ? `Swap requests for ${data.term.name} closed on ${formatDate(data.term.scheduleSwapDeadline)}.`
            : `Submit your request before ${formatDate(data.term.scheduleSwapDeadline)}.`}
        </Notice>

        {data.activeRequest && <ActiveRequest request={data.activeRequest} />}

        <section className="space-y-3" aria-labelledby="current-schedule-heading">
          <h2 id="current-schedule-heading" className="text-lg font-bold">Your current schedule</h2>
          <p className="text-sm text-muted">Filled in from your processed schedule. You can't change it here.</p>
          <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-y-1 text-sm">
            <dt className="text-muted">Current group</dt>
            <dd className="font-medium">{placementLabel(data.currentGroup)}</dd>
          </dl>
          <DaysOffSummary daysOff={data.currentSchedule.daysOff} />
          <WeeklySchedule sessions={data.currentSchedule.sessions} />
        </section>

        {canSubmit && (
          <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-surface p-4">
            <fieldset>
              <legend className="mb-2 text-lg font-bold">Desired groups</legend>
              <p className="mb-3 text-sm text-muted">Choose one or more tutorials you'd swap into. Only tutorials with exactly your courses are listed.</p>
              <div className="flex flex-wrap gap-2">
                {groups.map((group) => {
                  const checked = selected.includes(group.studyGroup)
                  return (
                    <label
                      key={group.studyGroup}
                      className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${checked ? 'border-brand' : 'border-line'}`}
                    >
                      <input
                        type="checkbox"
                        className="accent-brand"
                        checked={checked}
                        onChange={() => toggle(group.studyGroup)}
                      />
                      <span className="font-semibold">{placementLabel(group.studyGroup)}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted">Preview a group's schedule:</span>
              {groups.map((group) => (
                <button
                  key={group.studyGroup}
                  type="button"
                  className={`btn btn-sm ${previewGroup === group.studyGroup ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={previewGroup === group.studyGroup}
                  onClick={() => setPreviewGroup(previewGroup === group.studyGroup ? null : group.studyGroup)}
                >
                  T{group.studyGroup}
                </button>
              ))}
            </div>

            {preview && (
              <section className="space-y-3" aria-label={`Tutorial ${preview.studyGroup} schedule`}>
                <h3 className="font-bold">{placementLabel(preview.studyGroup)}: weekly schedule</h3>
                <DaysOffSummary daysOff={preview.daysOff} />
                <WeeklySchedule sessions={preview.sessions} showLegend={false} />
              </section>
            )}

            {submitError && <ErrorNotice error={submitError} />}

            <button type="submit" className={buttonPrimary} disabled={submitting || selected.length === 0}>
              {submitting ? 'Submitting…' : `Submit swap request${selected.length ? ` (${selected.length})` : ''}`}
            </button>
          </form>
        )}

        {!data.activeRequest && !data.term.deadlinePassed && groups.length === 0 && (
          <EmptyState title="No tutorial matches your courses">
            No other tutorial this term has exactly your courses, so a whole-schedule swap isn't possible right now.
          </EmptyState>
        )}

        <p className="text-sm text-muted">
          Looking to help someone else? See <Link to="/student/swap-requests" className="font-medium text-brand underline">open swap requests</Link> you could complete.
        </p>
      </div>
    </>
  )
}
