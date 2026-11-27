import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { ErrorNotice, Loading } from '../ui'
import { DecisionBadge, SettlementBadge } from './ExtraHoursUi'
import { apiErrorMessage, formatDateTime, historyActorLabel, historyEventLabel } from './extraHoursFormat'

export default function ExtraHoursHistory({ requestId, viewerRole, refreshKey = '' }) {
  const [history, setHistory] = useState([])
  const [retry, setRetry] = useState(0)
  const loadKey = `${requestId}|${refreshKey}|${retry}`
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
    return <Loading label="Loading history..." />
  }
  if (status === 'error') {
    return <ErrorNotice error={loaded.error} title="History could not be loaded" onRetry={() => setRetry(n => n + 1)} />
  }
  if (history.length === 0) {
    return <p className="muted" style={{ margin: 0 }}>No history yet.</p>
  }

  return <ol className="eh-history">
    {history.map((entry, index) => {
      const actor = historyActorLabel(entry.by, viewerRole)
      return <li key={`${entry.at}-${entry.event}-${index}`}>
        <div className="eh-history-heading"><strong>{historyEventLabel(entry)}</strong>
          {entry.decision === 'Approved' && entry.settlementStatus !== 'NotApplicable' ? <SettlementBadge status={entry.settlementStatus} /> : <DecisionBadge decision={entry.decision} />}
        </div>
        <div className="eh-history-meta"><time dateTime={entry.at}>{formatDateTime(entry.at)}</time><span>{actor ? `By ${actor}` : ''}{entry.reconstructed ? ' (reconstructed from saved dates)' : ''}</span></div>
        {entry.note && <p className="eh-history-note">{entry.note}</p>}
      </li>
    })}
  </ol>
}
