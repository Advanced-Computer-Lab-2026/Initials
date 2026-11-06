// Req 88: an advising student sees their Coordinator-approved extra-hours requests with the
// itemized cost. Choosing how to pay (req 90) is not built yet.
import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import { CostTable, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { apiErrorMessage, formatDate, styles, termLabel } from '../../components/extraHours/extraHoursFormat'

export default function MyExtraHours() {
  const { user } = useAuth()
  const isStudent = user?.role === 'student'
  const [requests, setRequests] = useState([])
  const [reloadKey, setReloadKey] = useState(0)
  // Which load finished last, and its error. While it differs from reloadKey we are loading.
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

  if (!isStudent) {
    return (
      <div style={styles.page}>
        <StateMessage tone="error" title="This page is only for advising students." />
      </div>
    )
  }

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>My extra hours</h1>
      <p style={styles.subtitle}>Your Coordinator-approved extra-hours requests and what they cost.</p>

      {status === 'loading' && <StateMessage title="Loading your requests…" />}

      {status === 'error' && (
        <StateMessage
          tone="error"
          title={error}
          action={
            <button type="button" style={styles.secondaryButton} onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          }
        />
      )}

      {status === 'ready' && requests.length === 0 && (
        <StateMessage title="You have no approved extra-hours requests" />
      )}

      {status === 'ready' && requests.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {requests.map((request) => (
            <article key={request.id} style={{ ...styles.card, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{termLabel(request.term) ?? 'Extra-hours request'}</h2>
                  <span style={{ ...styles.muted, fontSize: 14 }}>Approved on {formatDate(request.decidedAt)}</span>
                </div>
                <SettlementBadge status={request.settlementStatus} />
              </header>

              <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />

              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>Coordinator&apos;s note</h3>
                <p style={{ margin: 0, overflowWrap: 'anywhere' }}>{request.decisionNote || 'No note was added.'}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
