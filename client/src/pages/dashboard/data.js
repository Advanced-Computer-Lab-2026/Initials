import { useCallback, useEffect, useState } from 'react'

export function useLoad(loader, arg) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    Promise.resolve()
      .then(() => loader(arg))
      .then((data) => { if (live) setState({ status: 'ready', data }) })
      .catch((error) => { if (live) setState({ status: 'error', error }) })
    return () => { live = false }
  }, [loader, arg, attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { ...state, retry }
}

export const todayName = () => new Date().toLocaleDateString('en-US', { weekday: 'long' })

export const byTime = (a, b) => String(a.startTime).localeCompare(String(b.startTime))

export function typeOf(session) {
  const value = String(session.type || '').toLowerCase()
  if (value.startsWith('lec')) return 'lecture'
  if (value.startsWith('lab')) return 'lab'
  return 'tutorial'
}

