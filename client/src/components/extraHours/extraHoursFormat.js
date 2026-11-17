// Shared, non-component helpers for the extra-hours pages (reqs 86, 87, 88): allowed values,
// human-readable labels, number formatting and styles. Colours come only from theme.css.

export const DECISIONS = ['Pending', 'Approved', 'Rejected', 'Withdrawn']
export const SETTLEMENT_OPTIONS = ['PayNow', 'Defer', 'none']
export const SETTLEMENT_STATUSES = [
  'NotApplicable',
  'AwaitingPaymentChoice',
  'Paid',
  'DeferredToNextInstallment',
  'Failed',
  'Cancelled',
  'Refunded',
]
export const MAX_NOTE_LENGTH = 500

const SETTLEMENT_OPTION_LABELS = {
  PayNow: 'Pay now',
  Defer: 'Add to next installment',
  none: 'Not chosen yet',
}
const SETTLEMENT_STATUS_LABELS = {
  NotApplicable: 'Not applicable',
  AwaitingPaymentChoice: 'Awaiting Payment Choice',
  Paid: 'Paid',
  DeferredToNextInstallment: 'Deferred to Next Installment',
  Failed: 'Failed',
  Cancelled: 'Cancelled',
  Refunded: 'Refunded',
}

export const optionLabel = (option) => SETTLEMENT_OPTION_LABELS[option ?? 'none'] ?? option
export const statusLabel = (status) => SETTLEMENT_STATUS_LABELS[status] ?? status

const numberFormat = new Intl.NumberFormat('en-US')
export const formatNumber = (value) => (typeof value === 'number' ? numberFormat.format(value) : '—')
export const formatEGP = (value) => (typeof value === 'number' ? `EGP ${numberFormat.format(value)}` : '—')

export function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// Req 95: one line describing what happened in a history entry.
export function historyEventLabel(entry) {
  switch (entry.event) {
    case 'Submitted':
      return 'Request submitted'
    case 'Decided':
      return `${entry.decision} by the coordinator`
    case 'Withdrawn':
      return 'Request withdrawn'
    case 'SettlementOptionChosen':
      return `Payment choice: ${optionLabel(entry.settlementOption)}`
    case 'SettlementStatusChanged':
      return `Status changed to ${statusLabel(entry.settlementStatus)}`
    case 'Reversed':
      return entry.settlementStatus === 'Refunded' ? 'Payment refunded and entitlement revoked' : 'Deferred charge cancelled and entitlement revoked'
    default:
      return entry.event
  }
}

const ROLE_NAMES = { ta: 'an advisor', advisor: 'an advisor', coordinator: 'a coordinator', administrator: 'an administrator', system: 'the system' }

// Req 95: who did it. Staff get a name (when the server sends one); students only see the role,
// and their own actions as "you".
export function historyActorLabel(by, viewerRole) {
  if (!by?.role) return null
  if (viewerRole === 'student') return by.role === 'student' ? 'you' : ROLE_NAMES[by.role] ?? by.role
  if (by.name) return `${by.name} (${by.role})`
  return ROLE_NAMES[by.role] ?? by.role
}

// Works with both the coordinator view ({ course: { id, courseCode, name } }) and the
// student view ({ courseId, courseCode, name }). Code and name are null until the Course
// model is on our branch, so the end of the course id is shown instead.
export function courseLabel(row) {
  const code = row.courseCode ?? row.course?.courseCode
  const name = row.name ?? row.course?.name
  const id = row.courseId ?? row.course?.id
  if (code && name) return `${code} — ${name}`
  if (code || name) return code || name
  return id ? `Course …${String(id).slice(-6)}` : 'Unknown course'
}

export function termLabel(term) {
  if (!term || (!term.season && !term.academicYear)) return null
  return [term.season, term.academicYear].filter(Boolean).join(' ')
}

export function apiErrorMessage(error, fallback) {
  if (error?.response?.data?.message) return error.response.data.message
  if (error?.request && !error.response) return 'Cannot reach the server. Check your connection and try again.'
  return fallback
}

const buttonBase = { minHeight: 40, padding: '8px 16px', fontWeight: 600, borderRadius: 8, cursor: 'pointer' }

export const styles = {
  page: { maxWidth: 1100, margin: '0 auto', color: 'var(--text)' },
  heading: { margin: '0 0 4px', fontSize: 'clamp(22px, 4vw, 28px)' },
  subtitle: { margin: '0 0 20px', color: 'var(--text-muted)' },
  card: {
    padding: 16,
    border: '1px solid var(--border)',
    borderRadius: 12,
    backgroundColor: 'var(--bg-surface)',
  },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 600, minWidth: 0 },
  input: {
    width: '100%',
    minHeight: 40,
    padding: '8px 10px',
    color: 'var(--text)',
    backgroundColor: 'var(--bg-input)',
    border: '1px solid var(--border)',
    borderRadius: 8,
    fontWeight: 400,
  },
  primaryButton: { ...buttonBase, color: 'var(--accent-text)', backgroundColor: 'var(--accent)', border: '1px solid var(--accent)' },
  secondaryButton: { ...buttonBase, color: 'var(--text)', backgroundColor: 'transparent', border: '1px solid var(--border)' },
  dangerButton: { ...buttonBase, color: 'var(--danger)', backgroundColor: 'transparent', border: '1px solid var(--danger)' },
  muted: { color: 'var(--text-muted)' },
  errorText: { color: 'var(--danger)' },
}

export const disabledStyle = { opacity: 0.55, cursor: 'not-allowed' }
