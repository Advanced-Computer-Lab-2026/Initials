import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import { CostTable, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import ExtraHoursHistory from '../../components/extraHours/ExtraHoursHistory'
import { apiErrorMessage, formatDate, optionLabel, termLabel } from '../../components/extraHours/extraHoursFormat'

function RequestCard({ request, notice }) {
  const [showHistory, setShowHistory] = useState(false)
  const awaitingChoice = request.settlementStatus === 'AwaitingPaymentChoice'

  return (
    <article className="eh-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>{termLabel(request.term) ?? 'Extra-hours request'}</h2>
          <span className="muted" style={{ fontSize: 14 }}>Approved on {formatDate(request.decidedAt)}</span>
        </div>
        <SettlementBadge status={request.settlementStatus} />
      </header>

      <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />

      <div>
        <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>Coordinator&apos;s note</h3>
        <p style={{ margin: 0, overflowWrap: 'anywhere' }}>{request.decisionNote || 'No note was added.'}</p>
      </div>

      {request.settlementOption && (
        <p style={{ margin: 0 }}>
          <span className="muted">Your payment choice: </span>
          <strong>{optionLabel(request.settlementOption)}</strong>
        </p>
      )}

      {notice && (
        <p
          role="status"
          style={{ margin: 0, padding: 12, borderRadius: 8, border: '1px solid var(--accent)', backgroundColor: 'var(--bg-input)' }}
        >
          {notice}
        </p>
      )}

      {awaitingChoice && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <a href="/payments" className="btn btn-primary" style={{ textDecoration: 'none' }}>Choose payment method</a>
        </div>
      )}

      <div>
        <button
          type="button"
          className="btn btn-secondary" style={{ minHeight: 36 }}
          aria-expanded={showHistory}
          onClick={() => setShowHistory((open) => !open)}
        >
          {showHistory ? 'Hide history' : 'Show history'}
        </button>
        {showHistory && (
          <div style={{ marginTop: 12 }}>
            <ExtraHoursHistory
              requestId={request.id}
              viewerRole="student"
              refreshKey={`${request.settlementOption}|${request.settlementStatus}`}
            />
          </div>
        )}
      </div>
    </article>
  )
}

export default function MyExtraHours() {
  const { user } = useAuth()
  const isStudent = user?.role === 'student'
  const [requests, setRequests] = useState([])
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== reloadKey ? 'loading' : loaded.error ? 'error' : 'ready'
  const error = loaded.error

  useEffect(() => {
    if (!isStudent) return undefined
    let cancelled = false
    api
      .get('/extra-hours/mine', { params: { decision: 'Approved' } })
      .then(({ data }) => {
        if (cancelled) return
        setRequests(data.requests ?? [])
        setLoaded({ key: reloadKey, error: '' })
      })
      .catch((err) => {
        if (cancelled) return
        setLoaded({ key: reloadKey, error: apiErrorMessage(err, 'Could not load your extra-hours requests.') })
      })
    return () => {
      cancelled = true
    }
  }, [isStudent, reloadKey])

  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  if (!isStudent) {
    return (
      <div className="page">
        <StateMessage tone="error" title="This page is only for advising students." />
      </div>
    )
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>My extra hours</h1>
          <p>Your Coordinator-approved extra-hours requests, what they cost, and how you will pay.</p>
        </div>
      </header>

      {status === 'loading' && <StateMessage title="Loading your requests…" />}

      {status === 'error' && (
        <StateMessage
          tone="error"
          title={error}
          action={
            <button type="button" className="btn btn-secondary" onClick={reload}>
              Try again
            </button>
          }
        />
      )}

      {status === 'ready' && requests.length === 0 && <StateMessage title="You have no approved extra-hours requests" />}

      {status === 'ready' && requests.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </div>
      )}

    </div>
  )
}
