import { lazy, Suspense, useId, useState } from 'react'
import { Loading } from '../../components/ui'
import Icon from '../../components/Icon'
import AssignGroupPage from '../schedule/pages/AssignGroupPage'
import { ScheduleSessionProvider } from '../schedule/ScheduleSessionContext'

const NormalBachelorSchedule = lazy(() => import('./NormalBachelorSchedule'))
const StudentScheduleSection = lazy(() => import('./StudentScheduleSection'))

export default function NormalStudentTabs({ student, term, onSaved }) {
  const tabsId = useId()
  const [activeTab, setActiveTab] = useState('assign')
  const [visited, setVisited] = useState(['bachelor'])
  const tabs = [
    { id: 'assign', label: 'Assign tutorial', icon: 'assign' },
    { id: 'bachelor', label: 'Bachelor project', icon: 'book' },
    { id: 'schedule', label: 'Schedule', icon: 'grid' },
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

  return <div className="normal-student-tabs student-schedule-section">
    <div className="sector-view-switch schedule-overview-tabs" role="tablist" aria-label="Student scheduling">
      {tabs.map((tab, index) => <button type="button" key={tab.id} role="tab" id={`${tabsId}-${tab.id}`} aria-controls={`${tabsId}-${tab.id}-panel`} aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => selectTab(tab.id)} onKeyDown={event => moveTab(event, index)}><Icon name={tab.icon} />{tab.label}</button>)}
    </div>
    <div role="tabpanel" id={`${tabsId}-assign-panel`} aria-labelledby={`${tabsId}-assign`} hidden={activeTab !== 'assign'} className="student-sector-content normal-assignment">
      <ScheduleSessionProvider loadStudents={false}><AssignGroupPage fixedStudent={student} onSaved={onSaved} /></ScheduleSessionProvider>
    </div>
    <div role="tabpanel" id={`${tabsId}-bachelor-panel`} aria-labelledby={`${tabsId}-bachelor`} hidden={activeTab !== 'bachelor'} className="student-sector-content student-sector--bachelor">
      <Suspense fallback={<Loading label="Loading bachelor project..." />}><NormalBachelorSchedule student={student} onSaved={onSaved} /></Suspense>
    </div>
    <div role="tabpanel" id={`${tabsId}-schedule-panel`} aria-labelledby={`${tabsId}-schedule`} hidden={activeTab !== 'schedule'} className="student-sector-content student-sector--schedule-overview">
      {visited.includes('schedule') && <Suspense fallback={<Loading label="Loading schedule..." />}>
        <StudentScheduleSection studentId={student.id} studentType={student.studentType} initialTerm={term} />
      </Suspense>}
    </div>
  </div>
}
