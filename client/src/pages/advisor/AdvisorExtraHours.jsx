import '../../styles/AdvisorPortal.css'
import { StudentCell } from '../../components/staff-records/RecordControls'
import { PageHeader } from '../../components/ui'
import DataTable from '../../components/DataTable'
import Pagination from '../../components/Pagination'
import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import NewRequestForm from '../../components/extraHours/NewRequestForm'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { apiErrorMessage, formatDate, formatEGP } from '../../components/extraHours/extraHoursFormat'


export default function AdvisorExtraHours() {
  const { user } = useAuth()
  const isAdvisor = user?.role === 'ta' && user?.inAdvisingSystem === true
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [pageSize, setPageSize] = useState(5)
  const [result, setResult] = useState(null)
  const requestKey = `${page}#${pageSize}#${reloadKey}`
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== requestKey ? 'loading' : loaded.error ? 'error' : 'ready'
  const [selectedId, setSelectedId] = useState(null)
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!isAdvisor) return undefined
    let cancelled = false
    const key = `${page}#${pageSize}#${reloadKey}`
    api
      .get('/extra-hours/submitted', { params: { page, limit: pageSize } })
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
  }, [isAdvisor, page, pageSize, reloadKey])

  const handleCreated = useCallback((data) => {
    setCreating(false)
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
      <div className="page advisor-portal">
        <StateMessage tone="error" title="This page is only for advisors." />
      </div>
    )
  }

  const requests = result?.requests ?? []
  const selected = requests.find((r) => String(r.id) === String(selectedId)) ?? null

  if (selected) return <div className="page advisor-portal staff-records"><ExtraHoursDetails fullPage request={selected} viewerRole="ta" canWithdraw onClose={closeDetails} onDecided={handleWithdrawn} onConflict={reload} /></div>

  return (
    <div className="page advisor-portal staff-records">
      <header className="page-header">
        <div>
          <h1>Extra-hours requests</h1>
          <p>Request extra credit hours for one of your advising students and follow its progress.</p>
        </div>
      </header>

      <div className="advisor-request-toolbar"><button type="button" className={creating ? 'btn btn-secondary' : 'btn btn-primary'} onClick={() => setCreating(value => !value)}>{creating ? 'Back to requests' : 'New extra-hours request'}</button></div>
      {creating && <section className="panel"><header className="panel-header"><h2>New extra-hours request</h2></header><div className="panel-body"><NewRequestForm onCreated={handleCreated} /></div></section>}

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
          <DataTable layout="list" paginate={false}>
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
                  <tr key={request.id} className="is-clickable" onClick={() => setSelectedId(request.id)}>
                    <StudentCell student={request.student} label={`Open request for ${request.student?.studentId}`} onOpen={() => setSelectedId(request.id)} />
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
            </DataTable>

          <Pagination page={page} pageSize={pageSize} pageSizes={[5, 10, 20]} totalItems={result?.total ?? requests.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} noun="requests" />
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
