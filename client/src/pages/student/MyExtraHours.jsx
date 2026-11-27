import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import PaginatedList from '../../components/PaginatedList'
import { Notice, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { CostTable, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import ExtraHoursHistory from '../../components/extraHours/ExtraHoursHistory'
import { apiErrorMessage, formatDate, formatEGP, optionLabel, termLabel } from '../../components/extraHours/extraHoursFormat'

function RequestCard({ request, notice }) {
  const [showHistory, setShowHistory] = useState(false)
  const canPay = ['AwaitingPaymentChoice', 'Failed'].includes(request.settlementStatus)
  const historyId = `extra-hours-history-${request.id}`
  return <article className="eh-record">
    <header className="eh-record-header">
      <div className="eh-record-heading"><span className="eh-record-icon"><Icon name="book" /></span><div>
        <h2>{termLabel(request.term) || 'Extra-hours request'}</h2>
        <p className="eh-record-subtitle">{request.totalHours} extra credit hours</p>
      </div></div>
      <div className="eh-record-total"><strong>{formatEGP(request.totalCost)}</strong><SettlementBadge status={request.settlementStatus} /></div>
    </header>
    <div className="eh-record-body">
      <ul className="eh-request-courses">{request.courses.map((row, index) => <li key={row.courseId || index}><strong>{row.courseCode || row.course?.courseCode}</strong><span>{row.name || row.course?.name}</span><small>{row.requestedHours ?? row.creditHours} extra hours</small></li>)}</ul>
      <details className="eh-disclosure"><summary><Icon name="chevron-right" />Cost breakdown</summary><CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} /></details>
      {request.decisionNote && <div className="eh-request-note"><h3>Coordinator note</h3><p>{request.decisionNote}</p></div>}
      {request.settlementOption && <p className="eh-payment-note"><Icon name="wallet" />Payment choice: {optionLabel(request.settlementOption)}</p>}
      {notice && <Notice tone="success">{notice}</Notice>}
    </div>
    <footer className="eh-record-footer"><span>Approved {formatDate(request.decidedAt)}</span><div className="eh-inline-actions">
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={showHistory} aria-controls={historyId} onClick={() => setShowHistory(open => !open)}><Icon name="clock" />{showHistory ? 'Hide history' : 'Request history'}</button>
      <Link to={canPay ? '/payments' : '/payments?view=history'} className={`btn ${canPay ? 'btn-primary' : 'btn-secondary'} btn-sm`}><Icon name={canPay ? 'wallet' : 'records'} />{canPay ? 'Choose payment method' : 'Payments & receipts'}</Link>
    </div></footer>
    {showHistory && <div className="eh-record-body" id={historyId}><ExtraHoursHistory requestId={request.id} viewerRole="student" refreshKey={`${request.settlementOption}|${request.settlementStatus}`} /></div>}
  </article>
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
      <div className="page extra-hours-page">
        <StateMessage tone="error" title="This page is only for advising students." />
      </div>
    )
  }

  return (
    <div className="page extra-hours-page">
      <PageHeader title="My extra hours" actions={<Link className="btn btn-secondary" to="/payments"><Icon name="wallet" />Payments & receipts</Link>} />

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
        <PaginatedList defaultPageSize={4} showPageSize={false} noun="extra-hours requests" className="extra-hours-list">
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </PaginatedList>
      )}

    </div>
  )
}
