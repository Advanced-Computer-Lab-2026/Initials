import api from './axios.js'

const base = '/slot-change-requests'

export async function getMySlotChangeRequests() {
  const response = await api.get(base + '/me')
  return response.data
}

export async function createSlotChangeRequest(data) {
  const response = await api.post(base + '/me', data, { feedback: false })
  return response.data
}

export async function withdrawSlotChangeRequest(requestId) {
  const response = await api.post(`${base}/${encodeURIComponent(requestId)}/withdraw`, undefined, { feedback: false })
  return response.data
}

export async function getStaffSlotChangeFilterOptions({ signal } = {}) {
  const response = await api.get(base + '/staff/options', { signal })
  return response.data
}

export async function getStaffSlotChangeRequests(params, { signal } = {}) {
  const response = await api.get(base + '/staff', { params, signal })
  return response.data
}

export async function getStaffSlotChangeRequest(requestId, { signal } = {}) {
  const response = await api.get(`${base}/staff/${encodeURIComponent(requestId)}`, { signal })
  return response.data
}

export async function approveSlotChangeRequest(studentId, requestId, termId, replacementSlotId) {
  const response = await api.post(`/advising-drafts/${encodeURIComponent(studentId)}/slot-requests/${encodeURIComponent(requestId)}/decision`, {
    decision: 'approve', termId, replacementSlotId, responseNote: 'Slot changed',
  }, { feedback: false })
  return response.data
}

export async function rejectSlotChangeRequest(studentId, requestId, termId) {
  const response = await api.post(`/advising-drafts/${encodeURIComponent(studentId)}/slot-requests/${encodeURIComponent(requestId)}/decision`, {
    decision: 'reject', termId,
  }, { feedback: false })
  return response.data
}
