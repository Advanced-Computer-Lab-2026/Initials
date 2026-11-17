// Req 84 details panel, with the req 87 Approve / Reject actions (coordinator) and the req 96
// Withdraw action (submitting advisor) for Pending requests.
import { useEffect, useState } from 'react'
import DecisionDialog from './DecisionDialog'
import ExtraHoursHistory from './ExtraHoursHistory'
import WithdrawDialog from './WithdrawDialog'
import { CostTable, DecisionBadge, EligibilitySummary, SettlementBadge } from './ExtraHoursUi'
import { formatDate, optionLabel, styles, termLabel } from './extraHoursFormat'

const rowStyle = {
  display: 'grid',
  gridTemplateColumns: 'minmax(110px, 160px) minmax(0, 1fr)',
  gap: 8,
  padding: '8px 0',
  borderBottom: '1px solid var(--border)',
  fontSize: 14,
}

function Row({ label, children }) {
  return (
    <div style={rowStyle}>
      <span style={styles.muted}>{label}</span>
      <span style={{ overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  )
}

const personLabel = (person) => (person ? person.fullName || person.email || 'Unknown' : '—')

// canDecide: show Approve/Reject (coordinator only). canWithdraw: show Withdraw (the submitting
// advisor only). viewerRole: who is looking, for the history. onDecided also receives withdrawals.
export default function ExtraHoursDetails({
  request,
  onClose,
  onDecided,
  onConflict,
  canDecide = false,
  canWithdraw = false,
  viewerRole = 'coordinator',
}) {
  const [pendingDecision, setPendingDecision] = useState(null) // 'Approved' | 'Rejected' | null
  const [withdrawing, setWithdrawing] = useState(false)
  const dialogOpen = Boolean(pendingDecision) || withdrawing

  // Escape closes the panel, unless a dialog is open (it handles Escape itself).
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !dialogOpen) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialogOpen, onClose])

  const student = request.student

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        display: 'flex',
        justifyContent: 'flex-end',
        backgroundColor: 'color-mix(in srgb, var(--bg-page) 60%, transparent)',
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !dialogOpen) onClose()
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="extra-hours-details-title"
        style={{
          width: 'min(600px, 100%)',
          height: '100%',
          overflowY: 'auto',
          padding: 20,
          backgroundColor: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <p style={{ ...styles.muted, margin: 0, fontSize: 13 }}>Extra-hours request</p>
            <h2 id="extra-hours-details-title" style={{ margin: '4px 0 8px', fontSize: 22 }}>
              {personLabel(student)}
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <DecisionBadge decision={request.decision} />
              <SettlementBadge status={request.settlementStatus} />
            </div>
          </div>
          <button
            type="button"
            aria-label="Close details"
            style={{ ...styles.secondaryButton, minHeight: 36, padding: '0 12px', fontSize: 20 }}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {canWithdraw && request.decision === 'Pending' && (
          <div>
            <button type="button" style={styles.dangerButton} onClick={() => setWithdrawing(true)}>
              Withdraw request
            </button>
          </div>
        )}
        {canWithdraw && request.decision === 'Approved' && (
          <p style={{ ...styles.muted, margin: 0, fontSize: 14 }}>
            Approved requests cannot be withdrawn. They use the cancellation or refund flow.
          </p>
        )}

        {canDecide && request.decision === 'Pending' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" style={styles.primaryButton} onClick={() => setPendingDecision('Approved')}>
              Approve
            </button>
            <button type="button" style={styles.dangerButton} onClick={() => setPendingDecision('Rejected')}>
              Reject
            </button>
          </div>
        )}

        <section>
          <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Request</h3>
          <Row label="Student ID">{student?.studentId ?? '—'}</Row>
          <Row label="Student email">{student?.email ?? '—'}</Row>
          <Row label="Advisor">{personLabel(request.advisor)}</Row>
          <Row label="Term">{termLabel(request.term) ?? 'Not set'}</Row>
          <Row label="Submitted">{formatDate(request.createdAt)}</Row>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Itemized cost</h3>
          <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />
        </section>

        <section>
          <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Decision</h3>
          <Row label="Decision">{request.decision}</Row>
          <Row label="Response note">{request.decisionNote ?? '—'}</Row>
          <Row label="Decided by">{request.decidedBy ? personLabel(request.decidedBy) : '—'}</Row>
          <Row label="Decided on">{formatDate(request.decidedAt)}</Row>
        </section>

        <section>
          <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Settlement</h3>
          <Row label="Option">{optionLabel(request.settlementOption)}</Row>
          <Row label="Status">
            <SettlementBadge status={request.settlementStatus} />
          </Row>
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Eligibility summary</h3>
          <EligibilitySummary eligibility={request.eligibility} />
        </section>

        {/* Req 95. Reloads whenever the decision or settlement changes. */}
        <section>
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>History</h3>
          <ExtraHoursHistory
            requestId={request.id}
            viewerRole={viewerRole}
            refreshKey={`${request.decision}|${request.settlementOption}|${request.settlementStatus}`}
          />
        </section>
      </aside>

      {pendingDecision && (
        <DecisionDialog
          request={request}
          decision={pendingDecision}
          onCancel={() => setPendingDecision(null)}
          onDone={(updated, message) => {
            setPendingDecision(null)
            onDecided(updated, message)
          }}
          onConflict={onConflict}
        />
      )}

      {withdrawing && (
        <WithdrawDialog
          request={request}
          onCancel={() => setWithdrawing(false)}
          onDone={(updated, message) => {
            setWithdrawing(false)
            onDecided(updated, message)
          }}
          onConflict={onConflict}
        />
      )}
    </div>
  )
}
