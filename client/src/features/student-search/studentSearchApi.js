import { API_BASE_URL, authHeader } from '../../api/axios.js'

export async function searchStudents(query) {
  const params = new URLSearchParams({ q: query })
  const res = await fetch(`${API_BASE_URL}/students/search?${params}`, { headers: authHeader() })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || "Check your connection and try again.")
  }
  return res.json()
}
