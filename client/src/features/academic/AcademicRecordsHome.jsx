import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '../../components/Icon'
import { PageHeader } from '../../components/ui'
import AcademicHistory from './AcademicHistory'
import AcademicTranscript from './AcademicTranscript'
import './AcademicRecordsHome.css'

const RECORDS = [
  { id: 'progress', icon: 'check', title: 'Course progress' },
  { id: 'transcript', icon: 'records', title: 'Yearly transcript' },
]

export default function AcademicRecordsHome() {
  const [params, setParams] = useSearchParams()
  const active = params.get('view') === 'transcript' ? 'transcript' : 'progress'
  const [opened, setOpened] = useState(() => new Set([active]))

  function selectTab(id) {
    setOpened(previous => new Set([...previous, active, id]))
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (id === 'progress') next.delete('view')
      else next.set('view', id)
      return next
    })
  }

  function moveTab(event, index) {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % RECORDS.length
    else if (event.key === 'ArrowLeft') next = (index + RECORDS.length - 1) % RECORDS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = RECORDS.length - 1
    else return
    event.preventDefault()
    selectTab(RECORDS[next].id)
    document.getElementById(`records-tab-${RECORDS[next].id}`)?.focus()
  }

  return (
    <div className="page academic-records-page">
      <PageHeader title="Academic records" />
      <div className="academic-records-tabs" role="tablist" aria-label="Academic records">
        {RECORDS.map((record, index) => <button key={record.id} type="button" role="tab"
          id={`records-tab-${record.id}`} aria-controls={`records-panel-${record.id}`}
          aria-selected={active === record.id} tabIndex={active === record.id ? 0 : -1}
          onClick={() => selectTab(record.id)} onKeyDown={event => moveTab(event, index)}>
          <Icon name={record.icon} />{record.title}
        </button>)}
      </div>
      {RECORDS.map(record => <div key={record.id} id={`records-panel-${record.id}`} role="tabpanel"
        aria-labelledby={`records-tab-${record.id}`} hidden={active !== record.id} tabIndex={0}>
        {(opened.has(record.id) || active === record.id) && (record.id === 'progress' ? <AcademicHistory /> : <AcademicTranscript />)}
      </div>)}
    </div>
  )
}
