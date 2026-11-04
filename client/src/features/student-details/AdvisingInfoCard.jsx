import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { ErrorNotice, Loading } from '../../components/ui'

export default function AdvisingInfoCard({ studentId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-info/${encodeURIComponent(studentId)}`, { headers: authHeader(), signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Advising information could not be loaded.')
        if (!controller.signal.aborted) setData(body)
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message)
      }
    }
    load()
    return () => controller.abort()
  }, [studentId, reload])
  return <section className="panel">
    <div className="panel-header"><h2>Advising information</h2></div>
    <div className="panel-body">
      {error ? <ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} />
        : !data ? <Loading label="Loading advising information..." />
          : <dl className="detail-grid">
            <div><dt>Advising reason</dt><dd>{data.advisingReason}</dd></div>
            <div><dt>Credit-hour allowance</dt><dd>{data.creditHourAllowance.allowedHours === null ? 'Cannot calculate' : `${data.creditHourAllowance.allowedHours} hours`}<small>{data.creditHourAllowance.explanation}</small></dd></div>
            <div><dt>Schedule status</dt><dd>{data.scheduleStatus}</dd></div>
            <div><dt>Bachelor-project eligibility</dt><dd>{data.bachelorEligibility.eligible === null ? 'Cannot determine' : data.bachelorEligibility.eligible ? 'Eligible' : 'Not eligible'}<small>{data.bachelorEligibility.reason}</small></dd></div>
          </dl>}
    </div>
  </section>
}
