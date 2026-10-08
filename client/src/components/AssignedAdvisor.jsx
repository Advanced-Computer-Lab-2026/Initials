import { useEffect, useState } from 'react'
import api from '../api/axios'

export default function AssignedAdvisor() {
  const [advisor, setAdvisor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.get('/advisors/me', { signal: controller.signal }).then(({ data }) => setAdvisor(data.advisor))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not load your advisor.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])
  return <section className="portal-page"><header className="portal-page-heading"><div><p className="portal-eyebrow">STUDENT SUPPORT</p><h1>My advisor</h1><p>Your assigned academic advisor and contact details.</p></div></header>
    {loading ? <p role="status">Loading your advisor?</p> : error ? <p className="portal-error" role="alert">{error}</p> : <div className="portal-card advisor-management-card">{advisor ? <div className="advisor-management-result"><span className="portal-avatar">{advisor.fullName?.[0]}</span><div><h2>{advisor.fullName}</h2><a href={'mailto:' + advisor.email}>{advisor.email}</a></div></div> : <p>No advisor has been assigned to you yet.</p>}</div>}
  </section>
}
