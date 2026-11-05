import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { ErrorNotice, Loading } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import BachelorProjectCard from './BachelorProjectCard'
import AdvisingDraftCard from './AdvisingDraftCard'
import StudentPreferencesView from '../../components/StudentPreferencesView'

export default function AdvisingInfoCard({ studentId }) {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [termId, setTermId] = useState('')
  const [activeTab, setActiveTab] = useState('schedule')
  const tabs = [['schedule', 'Schedule'], ['preferences', 'Preferences'], ['bachelor', 'Bachelor project']]
  const tabId = name => `advising-${studentId}-${name}`

  function moveTab(event, index) {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    setActiveTab(tabs[next][0])
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus()
  }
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
  return <section className="panel advising-workspace" aria-label="Advising workspace"><section className="advising-overview">
    <div className="panel-header"><h2>Advising information</h2></div>
    <div className="panel-body">
      {error ? <ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} />
        : !data ? <Loading label="Loading advising information..." />
          : <dl className="detail-grid advising-summary">
            <div><dt>Advising reason</dt><dd>{data.advisingReason}</dd></div>
            <div><dt>Credit-hour allowance</dt><dd>{data.creditHourAllowance.allowedHours === null ? 'Cannot calculate' : `${data.creditHourAllowance.allowedHours} hours`}<small>{data.creditHourAllowance.explanation}</small></dd></div>
            <div><dt>Schedule status</dt><dd>{data.scheduleStatus}</dd></div>
            <div><dt>Bachelor-project eligibility</dt><dd>{data.bachelorEligibility.eligible === null ? 'Academic records needed' : data.bachelorEligibility.eligible ? 'Eligible' : 'Not eligible yet'}<small>{data.bachelorEligibility.reason}</small></dd></div>
          </dl>}
    </div>
  </section>
    {canManageProject && <>
      <div className="advising-tabs" role="tablist" aria-label="Advising tools">
        {tabs.map(([name, label], index) => <button key={name} type="button" role="tab" id={tabId(name)} aria-controls={`${tabId(name)}-panel`} aria-selected={activeTab === name} tabIndex={activeTab === name ? 0 : -1} onClick={() => setActiveTab(name)} onKeyDown={event => moveTab(event, index)}>{label}</button>)}
      </div>
      <div role="tabpanel" id={`${tabId('schedule')}-panel`} aria-labelledby={tabId('schedule')} hidden={activeTab !== 'schedule'} tabIndex={0}>
        <AdvisingDraftCard key={`draft-${studentId}`} studentId={studentId} onViewPreferences={() => setActiveTab('preferences')} />
      </div>
      <div role="tabpanel" id={`${tabId('preferences')}-panel`} aria-labelledby={tabId('preferences')} hidden={activeTab !== 'preferences'} tabIndex={0}>
        <section className="advising-preferences-tab">
          <div className="panel-header"><div><h2>Scheduling preferences</h2><p>Review the student's requests when choosing course times. Preferences are optional.</p></div></div>
          <div className="panel-body"><StudentPreferencesView compact key={studentId} studentId={studentId} /><button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('schedule')}>Back to schedule</button></div>
        </section>
      </div>
      <div role="tabpanel" id={`${tabId('bachelor')}-panel`} aria-labelledby={tabId('bachelor')} hidden={activeTab !== 'bachelor'} tabIndex={0}>
        <BachelorProjectCard key={studentId} studentId={studentId} onSaved={() => setReload(value => value + 1)} onManageCourses={() => setActiveTab('schedule')} />
      </div>
    </>}
  </section>
}
