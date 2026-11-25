import { API_BASE_URL, authHeader } from '../../api/axios.js'

async function getJson(path, signal) {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: authHeader(), signal })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message || "Check your connection and try again.")
  }
  return res.json()
}

export function fetchStudentWorkflowStatuses() {
  return getJson('/students/workflow-status')
}

export function fetchStudentFilterOptions() {
  return getJson('/students/filter-options')
}

export function fetchPendingWork() {
  return getJson('/students/pending-work')
}

export function fetchStudentDetails(id, { summary = false, signal } = {}) {
  return getJson(`/students/${encodeURIComponent(id)}${summary ? '?view=summary' : ''}`, signal)
}
