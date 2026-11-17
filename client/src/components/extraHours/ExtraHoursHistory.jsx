// Req 95: the status and decision history of one extra-hours request, oldest first.
// Used in the coordinator's details panel and on the student's request cards.
import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { DecisionBadge, SettlementBadge } from './ExtraHoursUi'
import { apiErrorMessage, formatDateTime, historyActorLabel, historyEventLabel, styles } from './extraHoursFormat'

// refreshKey: change it (e.g. after a decision or payment choice) to load the history again.
export default function ExtraHoursHistory({ requestId, viewerRole, refreshKey = '' }) {
  const [history, setHistory] = useState([])
  const [retry, setRetry] = useState(0)
  const loadKey = `${requestId}|${refreshKey}|${retry}`
  // Which load finished last, and its error. While it differs from loadKey we are loading.
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== loadKey ? 'loading' : loaded.error ? 'error' : 'ready'

  useEffect(() => {
    let cancelled = false
    const key = `${requestId}|${refreshKey}|${retry}`
    api
      .get(`/extra-hours/${requestId}/history`)
      .then(({ data }) => {
        if (cancelled) return
        setHistory(data.history ?? [])
        setLoaded({ key, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ key, error: apiErrorMessage(err, 'Could not load the history.') })
      })
    return () => {
      cancelled = true
    }
  }, [requestId, refreshKey, retry])

  if (status === 'loading') {
    return (
      <p role="status" style={{ ...styles.muted, margin: 0 }}>
        Loading history…
      </p>
    )
  }
  if (status === 'error') {
    return (
      <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span style={styles.errorText}>{loaded.error}</span>
        <button type="button" style={styles.secondaryButton} onClick={() => setRetry((n) => n + 1)}>
          Try again
        </button>
      </div>
    )
  }
  if (history.length === 0) {
    return <p style={{ ...styles.muted, margin: 0 }}>No history yet.</p>
  }

  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
      {history.map((entry, index) => {
        const actor = historyActorLabel(entry.by, viewerRole)
        const last = index === history.length - 1
        return (
          <li
            key={`${entry.at}-${entry.event}-${index}`}
            style={{
              position: 'relative',
              padding: '0 0 16px 20px',
              borderLeft: last ? '2px solid transparent' : '2px solid var(--border)',
              marginLeft: 5,
            }}
          >
            {/* Timeline dot */}
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: -7,
                top: 3,
                width: 12,
                height: 12,
                borderRadius: '50%',
                backgroundColor: last ? 'var(--accent)' : 'var(--bg-input)',
                border: '2px solid var(--accent)',
              }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <strong>{historyEventLabel(entry)}</strong>
              <DecisionBadge decision={entry.decision} />
              <SettlementBadge status={entry.settlementStatus} />
            </div>
            <div style={{ ...styles.muted, fontSize: 14, marginTop: 4 }}>
              {formatDateTime(entry.at)}
              {actor ? ` · by ${actor}` : ''}
              {entry.reconstructed ? ' · rebuilt from saved dates' : ''}
            </div>
            {entry.note && (
              <p style={{ margin: '6px 0 0', overflowWrap: 'anywhere' }}>
                <span style={styles.muted}>Note: </span>
                {entry.note}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}
