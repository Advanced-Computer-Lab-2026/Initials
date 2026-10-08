import { useEffect, useState } from 'react'
import { api } from '../schedule/api'
import { useApiQuery } from '../schedule/hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../schedule/components/WeeklySchedule'
import { placementLabel } from '../schedule/utils/groups'

// Staff's read-only view of one student's weekly schedule, per academic term (req 31).
// Administrators see any student; advisors and coordinators see advising students, drafts included.
function StudentScheduleCard({ studentId }) {
  const [terms, setTerms] = useState([])
  const [termId, setTermId] = useState('')
  const [termsError, setTermsError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/schedule-lookups/terms', { signal: controller.signal })
      .then(({ terms: list }) => { setTerms(list); setTermId(list[0]?.id ?? '') })
      .catch((error) => { if (error.name !== 'AbortError') setTermsError(error.message) })
    return () => controller.abort()
  }, [])

  const { data, error, loading } = useApiQuery(termId ? `/students/${studentId}/schedule?termId=${termId}` : null)
  const schedule = data?.schedule

  return (
    <section className="sd-card">
      <div className="sd-schedule-heading">
        <h2>Weekly schedule</h2>
        {terms.length > 0 && (
          <label>
            <span>Academic term</span>
            <select value={termId} onChange={(event) => setTermId(event.target.value)}>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {termsError && <p className="sw-message sw-error">Could not load academic terms: {termsError}</p>}
      {!termsError && !termId && !loading && <p className="sw-message">No academic terms have been created yet.</p>}
      {loading && <p className="sw-message">Loading schedule…</p>}
      {!loading && error?.status === 404 && <p className="sw-message">This student has no schedule for this term yet.</p>}
      {!loading && error && error.status !== 404 && <p className="sw-message sw-error">Could not load the schedule: {error.message}</p>}

      {!loading && schedule && (
        <>
          <p className="sw-message">{schedule.term.name} · {placementLabel(schedule.studyGroup)} · {schedule.status}</p>
          <div className="sd-schedule-days-off"><DaysOffSummary daysOff={schedule.daysOff} /></div>
          <WeeklySchedule sessions={schedule.sessions} />
        </>
      )}
    </section>
  )
}

export default StudentScheduleCard
