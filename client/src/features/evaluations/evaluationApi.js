import api from '../../api/axios'

// Feature 5: team evaluation scheduling. Every call shows its own result on the page,
// so the global toast is switched off (feedback: false).
const base = '/evaluations'
const quiet = { feedback: false }
const url = (id, path = '') => `${base}/${encodeURIComponent(id)}${path}`

export const listEvaluations = () => api.get(base).then((r) => r.data)
export const getEvaluation = (id) => api.get(url(id)).then((r) => r.data)
export const getMyTeachingCourses = () => api.get('/teaching/me').then((r) => r.data.courses || [])

// Staff
export const createEvaluation = (body) => api.post(base, body, quiet).then((r) => r.data)
export const addSlots = (id, body) => api.post(url(id, '/slots'), body, quiet).then((r) => r.data)
export const getDashboard = (id) => api.get(url(id, '/dashboard')).then((r) => r.data)
export const sendReminders = (id) => api.post(url(id, '/reminders'), undefined, quiet).then((r) => r.data)
// axios sends a DELETE body only through `data`.
export const getTeamAlternatives = (id, teamId) =>
  api.get(url(id, `/teams/${encodeURIComponent(teamId)}/alternatives`), quiet).then((r) => r.data)
export const getTeamSuggestions = (id, teamId) =>
  api.get(url(id, `/teams/${encodeURIComponent(teamId)}/suggestions`), quiet).then((r) => r.data)
export const staffCancelBooking = (id, teamId, reason, offeredSlotIds) =>
  api.delete(url(id, `/teams/${encodeURIComponent(teamId)}/booking`), { ...quiet, data: { reason, offeredSlotIds } }).then((r) => r.data)

// Students
export const saveTeam = (id, studentIds) => api.post(url(id, '/teams'), { studentIds }, quiet).then((r) => r.data)
export const getCommonSlots = (id) => api.get(url(id, '/common-slots')).then((r) => r.data)
export const bookSlot = (id, slotId) => api.post(url(id, '/booking'), { slotId }, quiet).then((r) => r.data)
export const cancelMyBooking = (id) => api.delete(url(id, '/booking'), quiet).then((r) => r.data)
export const requestMoreSlots = (id, note) => api.post(url(id, '/slot-request'), { note }, quiet).then((r) => r.data)
