const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : '—'
}

export function detailsUrl(id, base = '') {
  return `${base}/students/${encodeURIComponent(id)}`
}
