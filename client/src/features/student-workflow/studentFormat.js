const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

export function detailsUrl(id, base = '') {
  return `${base}/students/${encodeURIComponent(id)}`
}

export function formatWorkflowAction(value) {
  const labels = {
    DRAFT_SAVED: 'Draft saved', SENT_FOR_REVIEW: 'Sent for student review',
    CHANGE_REQUESTED: 'Session change requested', REVIEW_WITHDRAWN: 'Returned to draft',
    PROCESSED: 'Schedule processed', REOPENED: 'Schedule reopened',
  }
  if (!value) return 'Action not recorded'
  if (labels[value]) return labels[value]
  if (!value.includes('_')) return value
  const words = value.toLowerCase().replaceAll('_', ' ')
  return words[0].toUpperCase() + words.slice(1)
}
