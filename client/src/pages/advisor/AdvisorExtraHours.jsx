import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import NewRequestForm from '../../components/extraHours/NewRequestForm'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { apiErrorMessage, formatDate, formatEGP } from '../../components/extraHours/extraHoursFormat'

const PAGE_SIZE = 20

export default function AdvisorExtraHours() {
  const { user } = useAuth()
  const isAdvisor = user?.role === 'ta' && user?.inAdvisingSystem === true
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState(null)
  const requestKey = `${page}#${reloadKey}`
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
      <div className="page">
        <StateMessage tone="error" title="This page is only for advisors." />
      </div>
    )
  }

  const requests = result?.requests ?? []
  const selected = requests.find((r) => String(r.id) === String(selectedId)) ?? null
  const totalPages = result?.totalPages ?? 0

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Extra-hours requests</h1>
          <p>Request extra credit hours for one of your advising students and follow its progress.</p>
        </div>
      </header>

      <h2 style={{ fontSize: 18, margin: '0 0 12px' }}>New request</h2>
      <NewRequestForm onCreated={handleCreated} />

      {notice && (
        <p role="status" className="eh-card" style={{ margin: '16px 0 0', borderColor: 'var(--accent)' }}>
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
            <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
              Try again
            </button>
          }
        />
      )}
      {status === 'ready' && requests.length === 0 && <StateMessage title="You have not submitted any extra-hours requests yet" />}

      {status === 'ready' && requests.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <caption>Your extra-hours requests</caption>
              <thead>
                <tr>
                  <th>Student</th>
                  <th className="num">Hours</th>
                  <th className="num">Cost</th>
                  <th>Submitted</th>
                  <th>Decision</th>
                  <th>Payment</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td>
                      <span className="cell-title">{request.student?.fullName || 'Unknown student'}</span>
                      {request.student?.studentId && <span className="cell-sub">{request.student.studentId}</span>}
                    </td>
                    <td className="num">{request.totalHours}</td>
                    <td className="num nowrap">{formatEGP(request.totalCost)}</td>
                    <td className="nowrap">{formatDate(request.createdAt)}</td>
                    <td><DecisionBadge decision={request.decision} /></td>
                    <td><SettlementBadge status={request.settlementStatus} /></td>
                    <td>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedId(request.id)}>
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Request pages" className="pagination">
              <p className="count-note">Page {page} of {totalPages}</p>
              <div className="pagination-controls">
                <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </button>
              </div>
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
