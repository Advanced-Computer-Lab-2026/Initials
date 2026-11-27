import { lazy, Suspense, useId, useState } from 'react'
import { Loading } from '../../components/ui'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/AuthContext'

const StudentScheduleCard = lazy(() => import('./StudentScheduleCard'))
const StudentHistorySection = lazy(() => import('./StudentHistorySection'))

export default function StudentScheduleSection({ studentId, studentType, initialTerm, initialTab = 'weekly-schedule' }) {
  const { user } = useAuth()
  const canViewProcessing = studentType === 'Advising' && ['administrator', 'coordinator'].includes(user?.role)
  const firstTab = initialTab === 'schedule-history' && !canViewProcessing ? 'weekly-schedule' : initialTab
  const tabsId = useId()
  const [activeTab, setActiveTab] = useState(firstTab)
  const [visited, setVisited] = useState([firstTab])
  const tabs = [
    { id: 'weekly-schedule', label: 'Weekly schedule', icon: 'grid' },
    { id: 'workflow-history', label: 'Scheduling activity', icon: 'swap' },
    ...(canViewProcessing ? [{ id: 'schedule-history', label: 'Processing history', icon: 'records' }] : []),
  ]

  function selectTab(id) {
    setActiveTab(id)
    setVisited(previous => previous.includes(id) ? previous : [...previous, id])
  }

  function moveTab(event, index) {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    selectTab(tabs[next].id)
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus()
  }

  return <div className="student-schedule-section">
    <div className="sector-view-switch schedule-overview-tabs" role="tablist" aria-label="Schedule views">
      {tabs.map((tab, index) => <button type="button" key={tab.id} role="tab" id={`${tabsId}-${tab.id}`} aria-controls={`${tabsId}-${tab.id}-panel`} aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => selectTab(tab.id)} onKeyDown={event => moveTab(event, index)}><Icon name={tab.icon} />{tab.label}</button>)}
    </div>
    {tabs.map(tab => <div key={tab.id} role="tabpanel" id={`${tabsId}-${tab.id}-panel`} aria-labelledby={`${tabsId}-${tab.id}`} hidden={activeTab !== tab.id}>
      {visited.includes(tab.id) && <Suspense fallback={<Loading label={`Loading ${tab.label.toLowerCase()}...`} />}>
        {tab.id === 'weekly-schedule' ? <StudentScheduleCard studentId={studentId} initialTerm={initialTerm} /> : <StudentHistorySection studentId={studentId} section={tab.id} />}
      </Suspense>}
    </div>)}
  </div>
}
