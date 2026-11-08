// Req 88: an advising student sees their Coordinator-approved extra-hours requests with the
// itemized cost. Req 90: they choose Pay now or Add to next installment. Req 95: each card can
// show the request's status and decision history.
import { useCallback, useEffect, useState } from 'react'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import { CostTable, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import ExtraHoursHistory from '../../components/extraHours/ExtraHoursHistory'
import SettlementDialog from '../../components/extraHours/SettlementDialog'
import {
  apiErrorMessage,
  disabledStyle,
  formatDate,
  optionLabel,
  styles,
  termLabel,
} from '../../components/extraHours/extraHoursFormat'

// Req 91's payment page is not on this branch yet; when it is, navigate there instead.
const PAYMENT_PAGE_MISSING =
  'Payment page not available yet. Your choice is saved, and you can pay once online payment is added.'

function RequestCard({ request, notice, onChoose }) {
  const [showHistory, setShowHistory] = useState(false)
  const awaitingChoice = request.settlementStatus === 'AwaitingPaymentChoice'

  return (
    <article style={{ ...styles.card, display: 'flex', flexDirection: 'column', gap: 12 }}>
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

      {request.settlementOption && (
        <p style={{ margin: 0 }}>
          <span style={styles.muted}>Your payment choice: </span>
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
          {['PayNow', 'Defer'].map((option) => {
            const chosen = request.settlementOption === option
            return (
              <button
                key={option}
                type="button"
                style={{
                  ...(option === 'PayNow' ? styles.primaryButton : styles.secondaryButton),
                  ...(chosen ? disabledStyle : {}),
                }}
                disabled={chosen}
                onClick={() => onChoose(request, option)}
              >
                {optionLabel(option)}
                {chosen ? ' (chosen)' : ''}
              </button>
            )
          })}
        </div>
      )}

      <div>
        <button
          type="button"
          style={{ ...styles.secondaryButton, minHeight: 36 }}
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
  // Which load finished last, and its error. While it differs from reloadKey we are loading.
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== reloadKey ? 'loading' : loaded.error ? 'error' : 'ready'
  const error = loaded.error
  const [choosing, setChoosing] = useState(null) // { request, option } while the dialog is open
  const [notices, setNotices] = useState({}) // request id -> message shown on its card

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

  const handleChoose = useCallback((request, option) => setChoosing({ request, option }), [])
  const closeDialog = useCallback(() => setChoosing(null), [])
  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  const handleDone = useCallback((result) => {
    const updated = result.request
    setRequests((previous) => previous.map((r) => (String(r.id) === String(updated.id) ? updated : r)))
    setNotices((previous) => ({
      ...previous,
      [updated.id]: result.nextStep === 'payment' ? PAYMENT_PAGE_MISSING : result.message,
    }))
    setChoosing(null)
  }, [])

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
      <p style={styles.subtitle}>Your Coordinator-approved extra-hours requests, what they cost, and how you will pay.</p>

      {status === 'loading' && <StateMessage title="Loading your requests…" />}

      {status === 'error' && (
        <StateMessage
          tone="error"
          title={error}
          action={
            <button type="button" style={styles.secondaryButton} onClick={reload}>
              Try again
            </button>
          }
        />
      )}

      {status === 'ready' && requests.length === 0 && <StateMessage title="You have no approved extra-hours requests" />}

      {status === 'ready' && requests.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} notice={notices[request.id]} onChoose={handleChoose} />
          ))}
        </div>
      )}

      {choosing && (
        <SettlementDialog
          request={choosing.request}
          option={choosing.option}
          onCancel={closeDialog}
          onDone={handleDone}
          onConflict={reload}
        />
      )}
    </div>
  )
}
