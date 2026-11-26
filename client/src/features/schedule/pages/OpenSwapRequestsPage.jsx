import PaginatedList from '../../../components/PaginatedList'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import SwapTimetable from '../components/SwapTimetable'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm, Notice } from '../components/ui'
import { Badge, ErrorNotice as SwapErrorNotice } from '../../../components/ui'
import Icon from '../../../components/Icon'
import { placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function OpenSwapRequestsPage() {
  const session = useScheduleSession()
  return <AvailableSwaps key={session.termId} {...session} />
}

function AvailableSwaps({ studentId, termId, term }) {
  const [selected, setSelected] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [completed, setCompleted] = useState(null)
  const ready = studentId && termId
  const query = useApiQuery(ready ? `/swap-requests/open?termId=${termId}` : null)

  async function complete() {
    if (!selected || submitting || query.loading) return
    setSubmitting(true)
    setError(null)
    try {
      const result = await api(`/swap-requests/${selected.id}/complete`, { method: 'POST', body: { termId }, feedback: false })
      setCompleted(result)
      setSelected(null)
      window.dispatchEvent(new Event('notifications-updated'))
      query.reload()
    } catch (requestError) {
      setError(requestError)
      if ([403, 404, 409].includes(requestError.status)) { setSelected(null); query.reload() }
    } finally { setSubmitting(false) }
  }
  function review(request) {
    if (submitting) return
    setSelected(current => current?.id === request.id ? null : request)
    setError(null)
  }

  if (!ready) return <NeedsTerm />
  if (completed) return <Notice tone="success" title="Schedule swapped">
    <p>You moved from {placementLabel(completed.previousGroup)} to {placementLabel(completed.currentGroup)}. Your subjects stayed the same.</p>
    {completed.ownRequestWithdrawn && <p>Your previous open request was closed.</p>}
    <div className="row-actions">
      <Link to="/student/schedule" className="btn btn-primary btn-sm">View my schedule<Icon name="calendar" /></Link>
      <Link to="/student/my-swap-requests" className="btn btn-secondary btn-sm">View swap history</Link>
    </div>
  </Notice>
  if (query.loading && !query.data) return <LoadingBlock label="Loading open swap requests" />
  if (query.error?.status === 404) return <EmptyState title="No schedule yet">You need a processed schedule in {term?.name ?? 'this term'} to see available swaps.</EmptyState>
  if (query.error?.status === 403) return <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  const data = query.data
  if (!data) return null
  const deadline = new Date(data.term.scheduleSwapDeadline)

  return <div className="swap-available-page">
    {error && <SwapErrorNotice error={error} title="Swap could not be completed" />}
    {data.term.deadlinePassed ? <Notice tone="info" title="The swap deadline has passed">
      {Number.isFinite(deadline.getTime()) ? `Requests closed on ${dateFormat.format(deadline)}.` : 'Contact the coordinator about the deadline.'}
    </Notice> : <>
      <div className="swap-list-toolbar">
        <p><strong>{data.requests.length} {data.requests.length === 1 ? 'match' : 'matches'}</strong> for your tutorial {data.myGroup}</p>
        <span className="swap-inline-note"><Icon name="clock" />{Number.isFinite(deadline.getTime()) ? `Closes ${dateFormat.format(deadline)}` : 'Deadline not configured'}</span>
      </div>
      {query.loading && <p className="swap-muted" role="status">Refreshing available swaps…</p>}
      {data.requests.length === 0 ? <EmptyState title="No matching requests yet" action={<Link to="/student/swap-request" className="btn btn-primary btn-sm">Request a swap</Link>}>Nobody with your subjects has requested your tutorial yet.</EmptyState> :
        <PaginatedList className="swap-list" noun="swaps" defaultPageSize={5} pageSizes={[5, 10, 20]}>{data.requests.map(request => {
          const expanded = selected?.id === request.id
          return <article key={request.id} className={`swap-offer${expanded ? ' is-expanded' : ''}`} aria-label={`Swap into ${placementLabel(request.currentGroup)}`}>
            <header className="swap-offer-heading">
              <button type="button" className="swap-offer-trigger" aria-expanded={expanded} aria-controls={`swap-offer-${request.id}`} disabled={submitting || query.loading} onClick={() => review(request)}>
                <span className="swap-route" aria-hidden="true"><span className="swap-route-number">{data.myGroup}</span><Icon name="swap" /><span className="swap-route-number is-destination">{request.currentGroup}</span></span>
                <span><strong>Move to {placementLabel(request.currentGroup)}</strong><span className="swap-offer-subtitle">Wants {request.desiredGroups.map(group => `T${group}${group === data.myGroup ? ' (yours)' : ''}`).join(', ')}</span></span>
              </button>
              <Badge tone="success">Same subjects</Badge>
              <button type="button" className={`btn ${expanded ? 'btn-secondary' : 'btn-primary'} btn-sm`} disabled={submitting || query.loading} aria-expanded={expanded} aria-controls={`swap-offer-${request.id}`} onClick={() => review(request)}>{expanded ? 'Close preview' : 'Review swap'}<Icon name={expanded ? 'close' : 'chevron-right'} /></button>
            </header>
            {expanded && <div className="swap-offer-body" id={`swap-offer-${request.id}`}>
              <SwapTimetable sessions={request.sessions} daysOff={request.daysOff} />
              <section className="swap-confirmation-bar" aria-label="Confirm schedule swap" aria-busy={submitting}>
                <strong>Tutorial {data.myGroup} → Tutorial {request.currentGroup}</strong>
                <p>Exchange all lectures, tutorials and labs. Your subjects stay the same. Any open request you have in this term will close.</p>
                <div className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" disabled={submitting || query.loading} onClick={complete}>{submitting ? 'Completing swap…' : 'Confirm swap'}<Icon name="swap" /></button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => { setSelected(null); setError(null) }}>Keep my schedule</button>
                </div>
              </section>
            </div>}
          </article>
        })}</PaginatedList>}
    </>}
  </div>
}
