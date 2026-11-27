import { useEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { ReviewPanel } from '../staff-records/RecordControls'
import { Notice, PageHeader } from '../ui'
import DecisionDialog from './DecisionDialog'
import ExtraHoursHistory from './ExtraHoursHistory'
import WithdrawDialog from './WithdrawDialog'
import { CostTable, DecisionBadge, EligibilitySummary, SettlementBadge } from './ExtraHoursUi'
import { formatDate, optionLabel, termLabel } from './extraHoursFormat'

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
      <span className="muted">{label}</span>
      <span style={{ overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  )
}

const personLabel = (person) => (person ? person.fullName || person.email || 'Unknown' : '—')

function DrawerSection({ title, children }) {
  return <section><h3 style={{ margin: '0 0 8px', fontSize: 16 }}>{title}</h3>{children}</section>
}

export default function ExtraHoursDetails({
  request,
  onClose,
  onDecided,
  onConflict,
  canDecide = false,
  canWithdraw = false,
  viewerRole = 'coordinator',
  fullPage = false,
  feedback,
}) {
  const [pendingDecision, setPendingDecision] = useState(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const feedbackRef = useRef(null)
  const dialogOpen = Boolean(pendingDecision) || withdrawing

  useEffect(() => {
    if (!feedback) return
    feedbackRef.current?.focus({ preventScroll: true })
    feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [feedback])

  useEffect(() => {
    if (canDecide || fullPage) return
    function onKeyDown(event) {
      if (event.key === 'Escape' && !dialogOpen) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialogOpen, onClose, canDecide, fullPage])

  const student = request.student

  const Section = canDecide || fullPage ? ReviewPanel : DrawerSection
  const facts = <>
    <Section title="Request">
      <Row label="Student ID">{student?.studentId ?? '—'}</Row>
      <Row label="Student email">{student?.email ?? '—'}</Row>
      <Row label="Advisor">{personLabel(request.advisor)}</Row>
      <Row label="Term">{termLabel(request.term) ?? 'Not set'}</Row>
      <Row label="Submitted">{formatDate(request.createdAt)}</Row>
    </Section>

    <Section title="Itemized cost">
      <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />
    </Section>

    <Section title="Decision">
      <Row label="Decision">{request.decision}</Row>
      <Row label="Response note">{request.decisionNote ?? '—'}</Row>
      <Row label="Decided by">{request.decidedBy ? personLabel(request.decidedBy) : '—'}</Row>
      <Row label="Decided on">{formatDate(request.decidedAt)}</Row>
    </Section>

    <Section title="Settlement">
      <Row label="Option">{optionLabel(request.settlementOption)}</Row>
      <Row label="Status">
        <SettlementBadge status={request.settlementStatus} />
      </Row>
    </Section>

    <Section title="Eligibility summary">
      <EligibilitySummary eligibility={request.eligibility} />
    </Section>

    <Section title="History">
      <ExtraHoursHistory
        requestId={request.id}
        viewerRole={viewerRole}
        refreshKey={`${request.decision}|${request.settlementOption}|${request.settlementStatus}`}
      />
    </Section>
  </>

  if (canDecide || fullPage) return <div className="eh-request-details">
    <button type="button" className="back-link" onClick={onClose}><Icon name="arrow-left" />Back to extra-hours requests</button>
    <PageHeader title="Extra-hours request" description={[personLabel(student), student?.studentId].filter(Boolean).join(' · ')} actions={<DecisionBadge decision={request.decision} />} />
    {feedback && <div ref={feedbackRef} tabIndex={-1} className="eh-details-feedback"><Notice tone="success">{feedback}</Notice></div>}
    <ReviewPanel title="Request details">
      <dl className="eh-details-facts">
        <div><dt>Student ID</dt><dd>{student?.studentId || '—'}</dd></div>
        <div><dt>Student email</dt><dd>{student?.email || '—'}</dd></div>
        <div><dt>Advisor</dt><dd>{personLabel(request.advisor)}</dd></div>
        <div><dt>Academic term</dt><dd>{termLabel(request.term) || 'Not set'}</dd></div>
        <div><dt>Submitted</dt><dd>{formatDate(request.createdAt)}</dd></div>
      </dl>
    </ReviewPanel>
    <div className="eh-details-columns">
      <div className="eh-details-main">
        <ReviewPanel title="Course costs"><CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} /></ReviewPanel>
        <ReviewPanel title="Eligibility summary"><EligibilitySummary eligibility={request.eligibility} /></ReviewPanel>
        <ReviewPanel title="History"><ExtraHoursHistory requestId={request.id} viewerRole={viewerRole} refreshKey={`${request.decision}|${request.settlementOption}|${request.settlementStatus}`} /></ReviewPanel>
      </div>
      <div className="eh-details-aside">
        <ReviewPanel title={canDecide && request.decision === 'Pending' ? 'Your decision' : 'Decision'}>
          {canDecide && request.decision === 'Pending' ? pendingDecision ? (
            <DecisionDialog embedded key={pendingDecision} request={request} decision={pendingDecision}
              onCancel={() => setPendingDecision(null)} onConflict={onConflict}
              onDone={(updated, message) => { setPendingDecision(null); onDecided(updated, message) }} />
          ) : <div className="eh-decision-choices">
            <button type="button" className="btn btn-primary" onClick={() => setPendingDecision('Approved')}><Icon name="check" />Approve</button>
            <button type="button" className="btn btn-danger" onClick={() => setPendingDecision('Rejected')}><Icon name="close" />Reject</button>
          </div> : <dl className="eh-details-decision">
            <div><dt>Status</dt><dd><DecisionBadge decision={request.decision} /></dd></div>
            <div><dt>Response note</dt><dd>{request.decisionNote || '—'}</dd></div>
            <div><dt>Decided by</dt><dd>{personLabel(request.decidedBy)}</dd></div>
            <div><dt>Decided on</dt><dd>{formatDate(request.decidedAt)}</dd></div>
          </dl>}
          {canWithdraw && request.decision === 'Pending' && <div className="eh-decision-choices"><button type="button" className="btn btn-danger" onClick={() => setWithdrawing(true)}>Withdraw request</button></div>}
        </ReviewPanel>
        <ReviewPanel title="Payment">
          <dl className="eh-details-decision">
            <div><dt>Payment option</dt><dd>{optionLabel(request.settlementOption)}</dd></div>
            <div><dt>Payment status</dt><dd><SettlementBadge status={request.settlementStatus} /></dd></div>
          </dl>
        </ReviewPanel>
      </div>
    </div>
    {withdrawing && <WithdrawDialog request={request} onCancel={() => setWithdrawing(false)} onDone={(updated, message) => { setWithdrawing(false); onDecided(updated, message) }} onConflict={onConflict} />}
  </div>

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
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Extra-hours request</p>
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
            className="btn btn-secondary" style={{ minHeight: 36, padding: '0 12px', fontSize: 20 }}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {canWithdraw && request.decision === 'Pending' && (
          <div>
            <button type="button" className="btn btn-danger" onClick={() => setWithdrawing(true)}>
              Withdraw request
            </button>
          </div>
        )}
        {canWithdraw && request.decision === 'Approved' && (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Approved requests cannot be withdrawn. They use the cancellation or refund flow.
          </p>
        )}

        {facts}
      </aside>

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
