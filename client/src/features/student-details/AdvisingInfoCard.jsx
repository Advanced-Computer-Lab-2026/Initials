import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { ErrorNotice, Loading } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import BachelorProjectCard from './BachelorProjectCard'
import AdvisingDraftCard from './AdvisingDraftCard'

export default function AdvisingInfoCard({ studentId }) {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [termId, setTermId] = useState('')
  useEffect(() => {
    function refresh(event) {
      if (event.detail.studentId !== studentId) return
      setTermId(event.detail.term.id)
      setReload(value => value + 1)
    }
    window.addEventListener('bachelor-schedule-changed', refresh)
    return () => window.removeEventListener('bachelor-schedule-changed', refresh)
  }, [studentId])
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const query = termId ? `?termId=${encodeURIComponent(termId)}` : ''
        const response = await fetch(`${API_BASE_URL}/advising-info/${encodeURIComponent(studentId)}${query}`, { headers: authHeader(), signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Advising information could not be loaded.')
        if (!controller.signal.aborted) setData(body)
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message)
      }
    }
    load()
    return () => controller.abort()
  }, [studentId, reload, termId])
  const canManageProject = user?.role === 'coordinator' || (user?.role === 'ta' && user.inAdvisingSystem)
  return <><section className="panel">
    <div className="panel-header"><h2>Advising information</h2></div>
    <div className="panel-body">
      {error ? <ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} />
        : !data ? <Loading label="Loading advising information..." />
          : <dl className="detail-grid">
            <div><dt>Advising reason</dt><dd>{data.advisingReason}</dd></div>
            <div><dt>Credit-hour allowance</dt><dd>{data.creditHourAllowance.allowedHours === null ? 'Cannot calculate' : `${data.creditHourAllowance.allowedHours} hours`}<small>{data.creditHourAllowance.explanation}</small></dd></div>
            <div><dt>Schedule status</dt><dd>{data.scheduleStatus}</dd></div>
            <div><dt>Bachelor-project eligibility</dt><dd>{data.bachelorEligibility.eligible === null ? 'Academic records needed' : data.bachelorEligibility.eligible ? 'Eligible' : 'Not eligible yet'}<small>{data.bachelorEligibility.reason}</small></dd></div>
          </dl>}
    </div>
  </section>
    {canManageProject && <><AdvisingDraftCard key={`draft-${studentId}`} studentId={studentId} /><BachelorProjectCard key={studentId} studentId={studentId} onSaved={() => setReload(value => value + 1)} /></>}
  </>
}
