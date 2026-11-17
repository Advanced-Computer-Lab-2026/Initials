// Req 83: an advisor requests extra credit hours for an advising student, and sees the requests
// they submitted (with details and the req 95 history, but no Approve/Reject). Req 96: they can
// withdraw a request that is still Pending.
import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import NewRequestForm from '../../components/extraHours/NewRequestForm'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { apiErrorMessage, disabledStyle, formatDate, formatEGP, styles } from '../../components/extraHours/extraHoursFormat'

const PAGE_SIZE = 20

export default function AdvisorExtraHours() {
  const { user } = useAuth()
  const isAdvisor = user?.role === 'ta' && user?.inAdvisingSystem === true
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState(null)
  const requestKey = `${page}#${reloadKey}`
  // Which load finished last, and its error. While it differs from requestKey we are loading.
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== requestKey ? 'loading' : loaded.error ? 'error' : 'ready'
  const [selectedId, setSelectedId] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!isAdvisor) return undefined
    let cancelled = false
    const key = `${page}#${reloadKey}`
    api
      .get('/extra-hours/submitted', { params: { page, limit: PAGE_SIZE } })
      .then(({ data }) => {
        if (cancelled) return
        setResult(data)
        setLoaded({ key, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ key, error: apiErrorMessage(err, 'Could not load your submitted requests.') })
      })
    return () => {
      cancelled = true
    }
  }, [isAdvisor, page, reloadKey])

  const handleCreated = useCallback((data) => {
    setNotice(data.message)
    setPage(1)
    setReloadKey((key) => key + 1)
  }, [])
  const closeDetails = useCallback(() => setSelectedId(null), [])
  // Req 96: after a withdrawal, update that row in place and show the server's message.
  const handleWithdrawn = useCallback((updated, message) => {
    setResult((previous) =>
      previous
        ? { ...previous, requests: previous.requests.map((r) => (String(r.id) === String(updated.id) ? updated : r)) }
        : previous
    )
    setNotice(message || 'Request withdrawn.')
  }, [])
  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  if (!isAdvisor) {
    return (
      <div style={styles.page}>
        <StateMessage tone="error" title="This page is only for advisors." />
      </div>
    )
  }

  const requests = result?.requests ?? []
  const selected = requests.find((r) => String(r.id) === String(selectedId)) ?? null
  const totalPages = result?.totalPages ?? 0

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>Extra-hours requests</h1>
      <p style={styles.subtitle}>Request extra credit hours for one of your advising students and follow its progress.</p>

      <h2 style={{ fontSize: 18, margin: '0 0 12px' }}>New request</h2>
      <NewRequestForm onCreated={handleCreated} />

      {notice && (
        <p role="status" style={{ ...styles.card, margin: '16px 0 0', borderColor: 'var(--accent)' }}>
          {notice}
        </p>
      )}

      <h2 style={{ fontSize: 18, margin: '28px 0 12px' }}>Requests you submitted</h2>

      {status === 'loading' && <StateMessage title="Loading your requests…" />}
      {status === 'error' && (
        <StateMessage
          tone="error"
          title={loaded.error}
          action={
            <button type="button" style={styles.secondaryButton} onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          }
        />
      )}
      {status === 'ready' && requests.length === 0 && <StateMessage title="You have not submitted any extra-hours requests yet" />}

      {status === 'ready' && requests.length > 0 && (
        <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {requests.map((request) => (
              <li key={request.id} style={{ ...styles.card, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <strong style={{ display: 'block', overflowWrap: 'anywhere' }}>
                    {request.student?.fullName || 'Unknown student'}
                    {request.student?.studentId ? ` (${request.student.studentId})` : ''}
                  </strong>
                  <span style={{ ...styles.muted, fontSize: 14 }}>
                    {request.totalHours} hours · {formatEGP(request.totalCost)} · Submitted {formatDate(request.createdAt)}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <DecisionBadge decision={request.decision} />
                  <SettlementBadge status={request.settlementStatus} />
                </div>
                <button type="button" style={styles.secondaryButton} onClick={() => setSelectedId(request.id)}>
                  View details
                </button>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <nav aria-label="Pages" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}>
              <button
                type="button"
                style={{ ...styles.secondaryButton, ...(page <= 1 ? disabledStyle : {}) }}
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                style={{ ...styles.secondaryButton, ...(page >= totalPages ? disabledStyle : {}) }}
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}

      {selected && (
        <ExtraHoursDetails
          request={selected}
          viewerRole="ta"
          canWithdraw
          onClose={closeDetails}
          onDecided={handleWithdrawn}
          onConflict={reload}
        />
      )}
    </div>
  )
}
