import PaginatedList from '../../../components/PaginatedList'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useApiQuery } from '../hooks/useApiQuery'
import { EmptyState, ErrorNotice, LoadingBlock } from '../components/ui'
import { Badge } from '../../../components/ui'
import Icon from '../../../components/Icon'
import { placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
function formatDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? dateFormat.format(date) : '—'
}
const STATUS_TONE = { Open: 'warning', Completed: 'success', Withdrawn: 'neutral', Expired: 'danger' }
const STATUS_DATE_LABEL = { Completed: 'Completed', Withdrawn: 'Withdrawn', Expired: 'Expired' }

function RequestRow({ request, onWithdrawn }) {
  const [confirming, setConfirming] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [error, setError] = useState(null)
  const submitted = request.role === 'submitted'
  const original = submitted ? request.currentGroup : request.completedGroup
  const destination = submitted ? (request.completedGroup || request.desiredGroups.join(', ')) : request.currentGroup

  async function withdraw() {
    setWithdrawing(true)
    setError(null)
    try {
      await api(`/swap-requests/${request.id}/withdraw`, { method: 'POST', feedback: false })
      setConfirming(false)
      onWithdrawn()
    } catch (requestError) {
      setError(requestError)
      setConfirming(false)
      if ([404, 409].includes(requestError.status)) onWithdrawn()
    } finally { setWithdrawing(false) }
  }
  return <article className="swap-history-row" data-status={request.status} aria-label={`Swap request in ${request.term?.name ?? 'an unknown term'}`}>
    <div className="swap-history-main">
      <div className="swap-route" aria-hidden="true"><span className="swap-route-number">{original}</span><Icon name="swap" /><span className="swap-route-number is-destination">{request.status === 'Completed' ? destination : '…'}</span></div>
      <div className="swap-history-term"><strong>{request.term?.name ?? 'Unknown term'}</strong>
        <p>{placementLabel(original)} → {request.status === 'Completed' ? placementLabel(destination) : request.desiredGroups.map(group => `Tutorial ${group}`).join(', ')}</p>
        <p>{submitted ? 'You submitted this request' : 'You accepted this swap'}</p>
      </div>
      <div className="swap-history-dates"><p>Submitted {formatDate(request.submittedAt)}</p>{STATUS_DATE_LABEL[request.status] && <p>{STATUS_DATE_LABEL[request.status]} {formatDate(request.statusChangedAt)}</p>}</div>
      <div className="swap-history-state"><Badge tone={STATUS_TONE[request.status]}>{request.status}</Badge>
        {request.canWithdraw && !confirming && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(true)}>Withdraw request</button>}
      </div>
    </div>
    {error && <ErrorNotice error={error} />}
    {request.canWithdraw && confirming && <div className="swap-withdraw-confirmation" role="group" aria-label="Confirm withdrawal">
      <Icon name="alert" /><span>Withdraw this request? You can submit a new one later.</span>
      <button type="button" className="btn btn-danger btn-sm" onClick={withdraw} disabled={withdrawing}>{withdrawing ? 'Withdrawing…' : 'Yes, withdraw'}</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)} disabled={withdrawing}>Keep it</button>
    </div>}
  </article>
}

export default function MySwapRequestsPage() {
  const query = useApiQuery('/swap-requests/history')
  const [filter, setFilter] = useState('All')
  if (query.loading && !query.data) return <LoadingBlock label="Loading your swap requests" />
  if (query.error?.status === 403) return <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  const requests = query.data?.requests ?? []
  const hasOpenRequest = requests.some(request => request.role === 'submitted' && request.status === 'Open')
  const visible = requests.filter(request => filter === 'All' || request.status === filter)
  return <div className="swap-history-page">
    {hasOpenRequest && <div className="swap-callout swap-callout--active-request" role="status">
      <span className="swap-callout-icon"><Icon name="info" /></span>
      <div><strong>You already have an open request</strong><p className="swap-request-limit-note">You cannot submit another request while this one is open. To change your selection, withdraw it first.</p></div>
    </div>}
    <div className="swap-list-toolbar"><p><strong>{requests.length} {requests.length === 1 ? 'request' : 'requests'}</strong> across all terms</p><Link to="/student/swap-request" className="btn btn-primary btn-sm"><Icon name="plus" />New request</Link></div>
    <div className="swap-history-filters" role="group" aria-label="Filter request status">{['All', 'Open', 'Completed', 'Withdrawn', 'Expired'].map(status =>
      <button type="button" key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status}<span>{status === 'All' ? requests.length : requests.filter(request => request.status === status).length}</span></button>)}</div>
    <p className="sr-only" role="status">{visible.length} {filter === 'All' ? '' : filter.toLowerCase()} requests</p>
    {visible.length === 0 ? <EmptyState title={requests.length ? `No ${filter.toLowerCase()} requests` : 'No swap requests yet'}>
      {requests.length ? 'Choose another status to see your requests.' : 'Requests you submit or accept appear here.'}
    </EmptyState> : <PaginatedList className="swap-list" noun="requests">{visible.map(request => <RequestRow key={request.id} request={request} onWithdrawn={query.reload} />)}</PaginatedList>}
  </div>
}
