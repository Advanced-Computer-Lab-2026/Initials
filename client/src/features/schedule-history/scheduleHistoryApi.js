import { API_BASE_URL, authHeader } from '../../api/axios.js'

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
