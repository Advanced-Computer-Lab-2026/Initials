import { API_BASE_URL, authHeader } from '../../api/axios.js'
import { readExportInfo } from './exportInfo.js'

// One page of the schedule history of every advising student, newest first (req 123).
// `action` ('processed' or 'reopened'), `from` and `to` (as 2026-11-05) narrow it (req 124); leave them out for no filter.
// Both end days count in full, in Cairo time. `q` searches by student ID, or staff name or GUC email (req 125), and
// every filter given must match. A refused filter rejects with the server's message.
export async function fetchScheduleHistory({ page = 1, pageSize = 25, action, from, to, q } = {}) {
  const params = new URLSearchParams({ page, pageSize })
  if (q) params.set('q', q)
  if (action) params.set('action', action)
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  const res = await fetch(`${API_BASE_URL}/students/schedule-history?${params}`, { headers: authHeader() })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || 'Check your connection and try again.')
  }
  return res.json()
}

// The CSV file of ALL the entries matching the same search and filters as the list (req 126), not just the page on
// screen. Resolves to { blob, info }: the file, and what the server says about it (see readExportInfo). Rejects
// with a message fit to show: the server's own message when it refused the search or filters, otherwise a plain one.
export async function downloadScheduleHistoryCsv({ action, from, to, q } = {}) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (action) params.set('action', action)
  if (from) params.set('from', from)
  if (to) params.set('to', to)

  let res
  try {
    res = await fetch(`${API_BASE_URL}/students/schedule-history/export?${params}`, { headers: authHeader() })
  } catch {
    throw new Error('The export could not be reached. Check your connection and try again.')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || (res.status === 403 ? 'You do not have access to export the schedule history.' : 'The export could not be created. Please try again.'))
  }
  const blob = await res.blob()
  return { blob, info: readExportInfo(res.headers, `schedule-history-${new Date().toISOString().slice(0, 10)}.csv`) }
}
