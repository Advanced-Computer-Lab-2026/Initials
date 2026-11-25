import PaginatedList from '../../../components/PaginatedList'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useApiQuery } from '../hooks/useApiQuery'
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '../components/ui'
import { Badge } from '../../../components/ui'
import { placementLabel } from '../utils/groups'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

// Open: still waiting. Completed: the swap happened. Withdrawn and Expired: closed without a swap.
const STATUS_TONE = { Open: 'warning', Completed: 'success', Withdrawn: 'neutral', Expired: 'danger' }

const STATUS_DATE_LABEL = { Completed: 'Completed', Withdrawn: 'Withdrawn', Expired: 'Expired' }

const tutorials = (groups) => groups.map((group) => `Tutorial ${group}`).join(', ')

function RequestCard({ request, onWithdrawn }) {
  const [confirming, setConfirming] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [error, setError] = useState(null)
  const submitted = request.role === 'submitted'

  async function withdraw() {
    setWithdrawing(true)
    setError(null)
    try {
      await api(`/swap-requests/${request.id}/withdraw`, { method: 'POST' })
      onWithdrawn()
    } catch (requestError) {
      setError(requestError)
      setWithdrawing(false)
      setConfirming(false)
    }
  }

  return (
    <article className="space-y-3 rounded-lg border border-line bg-surface p-4" aria-label={`Swap request in ${request.term?.name ?? 'an unknown term'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">{request.term?.name ?? 'Unknown term'}</h2>
        <Badge tone={STATUS_TONE[request.status]}>{request.status}</Badge>
        <Badge plain>{submitted ? 'You submitted' : 'You completed'}</Badge>
      </div>

      <dl className="grid grid-cols-[11rem_minmax(0,1fr)] gap-y-1 text-sm">
        {submitted ? (
          <>
            <dt className="text-muted">Your group</dt>
            <dd className="font-medium">{placementLabel(request.currentGroup)}</dd>
            <dt className="text-muted">Desired groups</dt>
            <dd className="font-medium">{tutorials(request.desiredGroups)}</dd>
            {request.completedGroup && (
              <>
                <dt className="text-muted">Swapped into</dt>
                <dd className="font-medium">{placementLabel(request.completedGroup)}</dd>
              </>
            )}
          </>
        ) : (
          <>
            <dt className="text-muted">Your group before</dt>
            <dd className="font-medium">{request.completedGroup ? placementLabel(request.completedGroup) : '—'}</dd>
            <dt className="text-muted">Swapped into</dt>
            <dd className="font-medium">{placementLabel(request.currentGroup)}</dd>
          </>
        )}
        <dt className="text-muted">Submitted</dt>
        <dd className="font-medium">{formatDate(request.submittedAt)}</dd>
        {STATUS_DATE_LABEL[request.status] && (
          <>
            <dt className="text-muted">{STATUS_DATE_LABEL[request.status]}</dt>
            <dd className="font-medium">{formatDate(request.statusChangedAt)}</dd>
          </>
        )}
      </dl>

      {error && <ErrorNotice error={error} />}

      {request.canWithdraw && (
        confirming ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm withdrawal">
            <span className="text-sm font-medium">Withdraw this request? This can't be undone.</span>
            <button type="button" className="btn btn-danger btn-sm" onClick={withdraw} disabled={withdrawing}>
              {withdrawing ? 'Withdrawing…' : 'Yes, withdraw'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)} disabled={withdrawing}>
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(true)}>
            Withdraw request
          </button>
        )
      )}
    </article>
  )
}

// Req 38: the student's submitted and completed whole-schedule swap requests, with statuses.
// Req 39: withdraw an open request.
export default function MySwapRequestsPage() {
  const query = useApiQuery('/swap-requests/history')

  if (query.loading && !query.data) return <LoadingBlock label="Loading your swap requests" />

  if (query.error?.status === 403) {
    return (
      <>
        <PageHeader title="My swap requests" />
        <EmptyState title="Swaps aren't available for your account">{query.error.message}</EmptyState>
      </>
    )
  }
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />

  const requests = query.data?.requests ?? []

  return (
    <>
      <PageHeader
        title="My swap requests"
        description="Track your swaps across terms or withdraw an open request."
      />

      {requests.length === 0 ? (
        <EmptyState
          title="No swap requests yet"
          action={<Link to="/student/swap-request" className="btn btn-primary btn-sm">Request a swap</Link>}
        >
          Requests you submit, and requests you complete for other students, appear here.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <PaginatedList>{requests.map((request) => (
            <RequestCard key={request.id} request={request} onWithdrawn={query.reload} />
          ))}</PaginatedList>
        </div>
      )}
    </>
  )
}
