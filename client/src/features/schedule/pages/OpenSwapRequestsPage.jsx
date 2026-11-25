import PaginatedList from '../../../components/PaginatedList'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm, Notice, PageHeader } from '../components/ui'
import { placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

// Req 36: open whole-schedule swap requests the student is eligible to complete.
// Requests are anonymous: only the requester's group, schedule and desired groups are shown.
export default function OpenSwapRequestsPage() {
  const { studentId, termId, term } = useScheduleSession()

  const ready = studentId && termId
  const query = useApiQuery(ready ? `/swap-requests/open?termId=${termId}` : null)

  if (!ready) return <NeedsTerm />
  if (query.loading && !query.data) return <LoadingBlock label="Loading open swap requests" />

  if (query.error?.status === 404) {
    return (
      <>
        <PageHeader title="Open swap requests" />
        <EmptyState title="No schedule yet">
          You need a processed schedule in {term?.name ?? 'this term'} to see swap requests you could complete.
        </EmptyState>
      </>
    )
  }
  if (query.error?.status === 403) {
    return (
      <>
        <PageHeader title="Open swap requests" />
        <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
      </>
    )
  }
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />

  const data = query.data
  if (!data) return null

  return (
    <>
      <PageHeader
        title="Open swap requests"
        description={`Students who want to swap into your tutorial (${placementLabel(data.myGroup).toLowerCase()}) in ${data.term.name}, with exactly your courses. Requesters stay anonymous.`}
      />

      {data.term.deadlinePassed ? (
        <Notice tone="info" title="The swap deadline has passed">
          Swap requests for {data.term.name} closed on {dateFormat.format(new Date(data.term.scheduleSwapDeadline))}.
        </Notice>
      ) : data.requests.length === 0 ? (
        <EmptyState title="No open requests for you">
          Nobody with your courses has asked to swap into your tutorial yet.
        </EmptyState>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted">
            {data.requests.length} open {data.requests.length === 1 ? 'request' : 'requests'}
          </p>
          <PaginatedList>{data.requests.map((request, index) => (
            <article key={request.id} className="space-y-3 rounded-lg border border-line bg-surface p-4" aria-label={`Swap request ${index + 1}`}>
              <h2 className="text-lg font-bold">Request {index + 1}</h2>
              <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-y-1 text-sm">
                <dt className="text-muted">Their current group</dt>
                <dd className="font-medium">{placementLabel(request.currentGroup)}</dd>
                <dt className="text-muted">Desired groups</dt>
                <dd className="font-medium">
                  {request.desiredGroups.map((group) => (group === data.myGroup ? `Tutorial ${group} (yours)` : `Tutorial ${group}`)).join(', ')}
                </dd>
              </dl>
              <details className="rounded-lg border border-line px-4 py-3">
                <summary className="cursor-pointer text-sm font-semibold text-brand">
                  Their complete schedule (tutorial {request.currentGroup})
                </summary>
                <div className="mt-4 space-y-3">
                  <DaysOffSummary daysOff={request.daysOff} />
                  <WeeklySchedule sessions={request.sessions} showLegend={false} />
                </div>
              </details>
            </article>
          ))}</PaginatedList>
        </div>
      )}
    </>
  )
}
