// Shared components for the extra-hours pages (reqs 86, 87, 88): status badges, the itemized
// cost table, the eligibility summary and the loading/error/empty message box.
import { courseLabel, formatEGP, formatNumber, statusLabel, styles } from './extraHoursFormat'

const BADGE_TONES = {
  neutral: { color: 'var(--text)', borderColor: 'var(--border)' },
  accent: { color: 'var(--accent)', borderColor: 'var(--accent)' },
  danger: { color: 'var(--danger)', borderColor: 'var(--danger)' },
  muted: { color: 'var(--text-muted)', borderColor: 'var(--border)' },
}

export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '3px 10px',
        border: '1px solid',
        borderRadius: 999,
        backgroundColor: 'var(--bg-input)',
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        ...BADGE_TONES[tone],
      }}
    >
      {children}
    </span>
  )
}

const DECISION_TONES = { Pending: 'neutral', Approved: 'accent', Rejected: 'danger', Withdrawn: 'muted' }
const STATUS_TONES = {
  NotApplicable: 'muted',
  AwaitingPaymentChoice: 'neutral',
  Paid: 'accent',
  DeferredToNextInstallment: 'accent',
  Failed: 'danger',
  Cancelled: 'danger',
  Refunded: 'muted',
}

export function DecisionBadge({ decision }) {
  return <Badge tone={DECISION_TONES[decision]}>{decision}</Badge>
}

export function SettlementBadge({ status }) {
  return <Badge tone={STATUS_TONES[status]}>{statusLabel(status)}</Badge>
}

const cell = { padding: '10px 12px', borderBottom: '1px solid var(--border)', textAlign: 'left' }
const numberCell = { ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
const footCell = { ...cell, borderBottom: 'none' }
const footNumberCell = { ...numberCell, borderBottom: 'none' }

// Reqs 87 and 88: the itemized cost. Scrolls sideways on narrow screens instead of squashing.
export function CostTable({ courses = [], totalHours, totalCost }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', minWidth: 520, borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr style={{ color: 'var(--text-muted)' }}>
            <th style={cell}>Course</th>
            <th style={numberCell}>Credit hours</th>
            <th style={cell}>Repeat/New</th>
            <th style={numberCell}>Price per hour (EGP)</th>
            <th style={numberCell}>Subtotal (EGP)</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((row, index) => (
            <tr key={`${row.courseId ?? row.course?.id ?? 'course'}-${index}`}>
              <td style={cell}>{courseLabel(row)}</td>
              <td style={numberCell}>{formatNumber(row.creditHours)}</td>
              <td style={cell}>{row.isRepeat ? 'Repeat' : 'New'}</td>
              <td style={numberCell}>{formatNumber(row.pricePerHour)}</td>
              <td style={numberCell}>{formatNumber(row.subtotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr style={{ fontWeight: 700 }}>
            <td style={footCell}>Total</td>
            <td style={footNumberCell}>{formatNumber(totalHours)}</td>
            <td style={footCell} />
            <td style={footCell} />
            <td style={footNumberCell}>{formatEGP(totalCost)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

const yesNo = (value) => (value === true ? 'Yes' : value === false ? 'No' : '—')
const hours = (value) => (value != null ? `${value} hours` : '—')

// The eligibility snapshot saved on the request (req 83, re-confirmed on approval in req 87).
export function EligibilitySummary({ eligibility }) {
  if (!eligibility) {
    return <p style={styles.muted}>No eligibility check was saved for this request.</p>
  }
  const rows = [
    ['Semester', formatNumber(eligibility.semester)],
    ['GPA', typeof eligibility.gpa === 'number' ? eligibility.gpa.toFixed(2) : '—'],
    ['On probation', yesNo(eligibility.onProbation)],
    ['Standard allowance', hours(eligibility.standardAllowance)],
    ['Extra hours already active', hours(eligibility.currentExtraHours)],
    ['Graduating within one year', yesNo(eligibility.graduatingWithinYear)],
    ['Maximum total allowed', hours(eligibility.maxTotalAllowed)],
  ]
  const termStyle = { padding: '6px 0', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' }
  const valueStyle = { margin: 0, padding: '6px 0', textAlign: 'right', borderBottom: '1px solid var(--border)' }
  return (
    <>
      <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', margin: 0, fontSize: 14 }}>
        {rows.map(([term, value]) => (
          <div key={term} style={{ display: 'contents' }}>
            <dt style={termStyle}>{term}</dt>
            <dd style={valueStyle}>{value}</dd>
          </div>
        ))}
      </dl>
      {eligibility.reasons?.length > 0 && (
        <ul style={{ ...styles.errorText, margin: '8px 0 0', paddingLeft: 20 }}>
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </>
  )
}

// Loading, error and empty states share one look. role="status"/"alert" lets screen readers announce them.
export function StateMessage({ title, children, action, tone = 'neutral' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      style={{
        ...styles.card,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: 32,
        textAlign: 'center',
      }}
    >
      <strong style={tone === 'error' ? styles.errorText : undefined}>{title}</strong>
      {children && <span style={styles.muted}>{children}</span>}
      {action}
    </div>
  )
}
