import { authHeader } from '../../api/axios.js'

export async function fetchAcademic(path, { signal, responseType = 'json' } = {}) {
  const response = await fetch(`/api/academic/${path}`, {
    credentials: 'include', headers: { ...authHeader(), Accept: responseType === 'blob' ? 'application/pdf' : 'application/json' }, signal,
  })
  if (responseType === 'blob' && response.ok && response.headers.get('content-type')?.includes('application/pdf')) {
    return response.blob()
  }
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await response.json() : null
  if (responseType === 'blob' || !response.ok || !body || !Object.hasOwn(body, 'data')) {
    const message = response.status === 401 ? 'Please sign in to view academic records.' :
      response.status === 403 ? 'You do not have permission to view these records.' :
        body?.error?.message || 'Academic records are unavailable. Please try again.'
    throw new Error(message)
  }
  return body.data
}
