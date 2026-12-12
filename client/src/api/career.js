// All Career Path requests. `api` already adds the /api prefix and the login token.
import api from './axios.js'

export async function getCareerPaths({ signal } = {}) {
  const { data } = await api.get('/career-paths', { signal })
  return data
}

export async function createCareerPath(path) {
  const { data } = await api.post('/career-paths', path, { feedback: false })
  return data
}

export async function addCareerPathSkill(pathId, name) {
  const { data } = await api.post(`/career-paths/${pathId}/skills`, { name }, { feedback: false })
  return data
}

export async function removeCareerPath(pathId) {
  await api.delete(`/career-paths/${pathId}`, { feedback: false })
}

export async function removeCareerPathSkill(pathId, skillId) {
  const { data } = await api.delete(`/career-paths/${pathId}/skills/${skillId}`, { feedback: false })
  return data
}

// A POST that only reads, so the automatic "Created successfully" popup is switched off.
// `signal` lets the page cancel a request whose selection is already out of date.
export async function getRecommendations(careerPathId, skillIds, { signal } = {}) {
  const { data } = await api.post('/career/recommendations', { careerPathId, skillIds }, { feedback: false, signal })
  return data
}

export async function getElectiveCourses({ signal } = {}) {
  const { data } = await api.get('/career/mappings', { signal })
  return data
}

export async function getElectiveMapping(courseId, { signal } = {}) {
  const { data } = await api.get(`/career/mappings/${courseId}`, { signal })
  return data
}

export async function saveElectiveMapping(courseId, mapping) {
  const { data } = await api.put(`/career/mappings/${courseId}`, mapping, { feedback: false })
  return data
}

export async function getCareerExplorer({ signal } = {}) {
  const { data } = await api.get('/career/explorer', { signal })
  return data
}

export async function getCareerManagement({ signal } = {}) {
  const { data } = await api.get('/career/management', { signal })
  return data
}

export function updateCareerPath(pathId, body) {
  return api.patch('/career-paths/' + pathId, body, { feedback: false })
}

export function saveCareerSkill(skillId, body) {
  return skillId ? api.patch('/career/skills/' + skillId, body, { feedback: false })
    : api.post('/career/skills', body, { feedback: false })
}

export function deactivateCareerSkill(skillId) {
  return api.delete('/career/skills/' + skillId, { feedback: false })
}

export function updateElectivePathMapping(courseId, pathId, body) {
  return api.patch('/career/mappings/' + courseId + '/paths/' + pathId, body, { feedback: false })
}

export function saveElectiveSkills(courseId, body) {
  return api.put('/career/mappings/' + courseId + '/skills', body, { feedback: false })
}

export function saveCareerElectives(pathId, body) {
  return api.put('/career-paths/' + pathId + '/electives', body, { feedback: false })
}
