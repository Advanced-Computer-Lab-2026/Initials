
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
const currencyFormat = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatNumber = (value) => (typeof value === 'number' ? numberFormat.format(value) : '—')
export const formatEGP = (value) => (typeof value === 'number' ? `EGP ${currencyFormat.format(value)}` : '—')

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

export function historyActorLabel(by, viewerRole) {
  if (!by?.role) return null
  if (viewerRole === 'student') return by.role === 'student' ? 'you' : ROLE_NAMES[by.role] ?? by.role
  if (by.name) return `${by.name} (${by.role})`
  return ROLE_NAMES[by.role] ?? by.role
}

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
