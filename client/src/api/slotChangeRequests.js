import axios from 'axios'
import { authHeader } from './axios.js'
import { attachFeedbackInterceptor } from '../utils/feedback.js'

const API_BASE_URL = import.meta.env?.VITE_API_URL || ''
const client = axios.create({ baseURL: `${API_BASE_URL}/api/slot-change-requests` })
client.interceptors.request.use((config) => ({ ...config, headers: { ...config.headers, ...authHeader() } }))
attachFeedbackInterceptor(client)

export async function getMySlotChangeRequests() {
  const response = await client.get('/me')
  return response.data
}

export async function createSlotChangeRequest(data) {
  const response = await client.post('/me', data)
  return response.data
}

export async function withdrawSlotChangeRequest(requestId) {
  const response = await client.post(`/${encodeURIComponent(requestId)}/withdraw`)
  return response.data
}

export async function getStaffSlotChangeFilterOptions({ signal } = {}) {
  const response = await client.get('/staff/options', { signal })
  return response.data
}

export async function getStaffSlotChangeRequests(params, { signal } = {}) {
  const response = await client.get('/staff', { params, signal })
  return response.data
}

export async function getStaffSlotChangeRequest(requestId, { signal } = {}) {
  const response = await client.get(`/staff/${encodeURIComponent(requestId)}`, { signal })
  return response.data
}
