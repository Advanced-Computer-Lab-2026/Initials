const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'

// TEMPORARY: role header until real authentication is merged into main.
async function getJson(path, role) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'x-user-role': role },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || `Request failed (${res.status})`)
  }
  return res.json()
}

export function fetchStudentWorkflowStatuses(role = 'coordinator') {
  return getJson('/api/students/workflow-status', role)
}

export function fetchStudentDetails(id, role = 'coordinator') {
  return getJson(`/api/students/${encodeURIComponent(id)}`, role)
}
