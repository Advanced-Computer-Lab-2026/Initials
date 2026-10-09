import { useState } from 'react'
import AcademicHistory from '../academic/AcademicHistory'
import AcademicTranscript from '../academic/AcademicTranscript'
import StudentPreferencesView from '../../components/StudentPreferencesView'

const TABS = [
  { id: 'history', label: 'Course progress' },
  { id: 'transcript', label: 'Transcript' },
  { id: 'preferences', label: 'Scheduling preferences' },
]

// An advising student's academic records and submitted preferences, one tab each.
export default function AdvisingStudentRecords({ studentId }) {
  const [activeTab, setActiveTab] = useState('history')

  if (!studentId) return null

  return (
    <section aria-labelledby="student-records-title">
      <h2 className="section-title" id="student-records-title">Records</h2>

      <div className="tabs" role="tablist" aria-label="Student records" style={{ margin: '10px 0 20px' }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`student-record-panel-${tab.id}`}
            id={`student-record-tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="stack" role="tabpanel" id={`student-record-panel-${activeTab}`} aria-labelledby={`student-record-tab-${activeTab}`}>
        {activeTab === 'history' && <AcademicHistory studentId={studentId} />}
        {activeTab === 'transcript' && <AcademicTranscript studentId={studentId} />}
        {activeTab === 'preferences' && <StudentPreferencesView studentId={studentId} />}
      </div>
    </section>
  )
}
