import { useEffect, useState } from 'react'
import api from '../api/axios'
import { EmptyState, ErrorNotice, Loading, PageHeader, initialsOf } from '../components/ui'

export default function MyAdvisor() {
  const [advisor, setAdvisor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/advisors/me', { signal: controller.signal })
      .then(({ data }) => { setAdvisor(data.advisor); setError('') })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  return (
    <div className="page page-narrow">
      <PageHeader title="My advisor" description="Your advisor builds your schedule with you and reviews your requests." />

      {loading ? <Loading label="Loading your advisor…" />
        : error ? <ErrorNotice error={error} title="Your advisor could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : advisor ? (
          <section className="panel">
            <div className="panel-body identity">
              <span className="avatar avatar-lg" aria-hidden="true">{initialsOf(advisor.fullName)}</span>
              <div className="identity-text"><h2>{advisor.fullName}</h2><p>{advisor.email}</p></div>
              <a className="btn btn-primary" href={'mailto:' + advisor.email}>Email advisor</a>
            </div>
          </section>
        ) : (
          <EmptyState title="No advisor assigned yet">A coordinator will assign you an advisor. You’ll get a notification when that happens.</EmptyState>
        )}
    </div>
  )
}
