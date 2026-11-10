import { API_BASE_URL, authHeader } from '../../api/axios.js'

// One page of the schedule history of every advising student, newest first (req 123).
export async function fetchScheduleHistory({ page = 1, pageSize = 25 } = {}) {
  const params = new URLSearchParams({ page, pageSize })
  const res = await fetch(`${API_BASE_URL}/students/schedule-history?${params}`, { headers: authHeader() })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || 'Check your connection and try again.')
  }
  return res.json()
}
