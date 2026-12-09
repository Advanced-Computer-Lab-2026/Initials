// All Career Path requests. `api` already adds the /api prefix and the login token.
import api from './axios.js'

export async function getCareerPaths() {
  const { data } = await api.get('/career-paths')
  return data
}

// A POST that only reads, so the automatic "Created successfully" popup is switched off.
// `signal` lets the page cancel a request whose selection is already out of date.
export async function getRecommendations(careerPathId, skillIds, { signal } = {}) {
  const { data } = await api.post('/career/recommendations', { careerPathId, skillIds }, { feedback: false, signal })
  return data
}

export async function getPreference() {
  const { data } = await api.get('/career/preference')
  return data
}

export async function savePreference(careerPathId, skillIds) {
  // The page shows its own saved / failed message next to the button.
  const { data } = await api.put('/career/preference', { careerPathId, skillIds }, { feedback: false })
  return data
}
