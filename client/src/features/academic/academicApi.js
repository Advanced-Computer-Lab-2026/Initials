export async function fetchAcademic(path, { signal } = {}) {
  const response = await fetch(`/api/academic/${path}`, {
    credentials: 'include', headers: { Accept: 'application/json' }, signal,
  })
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await response.json() : null
  if (!response.ok || !body || !Object.hasOwn(body, 'data')) {
    const message = response.status === 401 ? 'Please sign in to view academic records.' :
      response.status === 403 ? 'You do not have permission to view these records.' :
        body?.error?.message || 'Academic records are unavailable. Please try again.'
    throw new Error(message)
  }
  return body.data
}
