import { useEffect, useMemo, useState } from 'react'
import { fetchAcademic } from './academicApi'

export function useAcademicResource(path, request = fetchAcademic) {
  const [version, setVersion] = useState(0)
  const requestKey = useMemo(() => ({ path, version, request }), [path, version, request])
  const [state, setState] = useState({ requestKey: null, data: null, error: null })
  useEffect(() => {
    if (!path) return
    const abort = new AbortController()
    let active = true
    Promise.resolve().then(() => request(path, { signal: abort.signal }))
      .then(data => { if (active) setState({ requestKey, data, error: null }) })
      .catch(error => {
        if (active) setState({ requestKey, data: null, error: error.message || 'Unable to load records.' })
      })
    return () => { active = false; abort.abort() }
  }, [path, request, requestKey])
  const current = state.requestKey === requestKey
  return {
    data: path && current ? state.data : null,
    error: path && current ? state.error : null,
    loading: Boolean(path && !current),
    retry: () => setVersion(value => value + 1),
  }
}
