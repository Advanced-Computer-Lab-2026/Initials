const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

// TEMPORARY: role header until real authentication is merged into main.
export async function searchStudents(query, role = 'coordinator') {
  const params = new URLSearchParams({ q: query })
  const res = await fetch(`${API_URL}/api/students/search?${params}`, {
    headers: { 'x-user-role': role },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || `Request failed (${res.status})`)
  }
  return res.json()
}
