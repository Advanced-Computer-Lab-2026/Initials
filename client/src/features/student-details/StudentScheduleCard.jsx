import { useEffect, useState } from 'react'
import { api } from '../schedule/api'
import { useApiQuery } from '../schedule/hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../schedule/components/WeeklySchedule'
import { placementLabel } from '../schedule/utils/groups'
import { EmptyState, ErrorNotice, Loading } from '../../components/ui'

// Staff's read-only view of one student's weekly schedule, per academic term (req 31).
// Administrators see any student; advisors and coordinators see advising students, drafts included.
function StudentScheduleCard({ studentId }) {
  const [terms, setTerms] = useState([])
  const [termId, setTermId] = useState('')
  const [termsLoaded, setTermsLoaded] = useState(false)
  const [termsError, setTermsError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/schedule-lookups/terms', { signal: controller.signal })
      .then(({ terms: list }) => { setTerms(list); setTermId(list[0]?.id ?? ''); setTermsLoaded(true) })
      .catch((error) => { if (error.name !== 'AbortError') setTermsError(error.message) })
    return () => controller.abort()
  }, [])

  const { data, error, loading, reload } = useApiQuery(termId ? `/students/${studentId}/schedule?termId=${termId}` : null)
  const schedule = data?.schedule

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Weekly schedule</h2>
          {!loading && schedule && <p>{placementLabel(schedule.studyGroup)} · {schedule.status}</p>}
        </div>
        {terms.length > 0 && (
          <label className="field" style={{ minWidth: 200 }}>
            <span className="sr-only">Academic term</span>
            <select value={termId} onChange={(event) => setTermId(event.target.value)}>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="panel-body stack">
        {termsError && <ErrorNotice error={termsError} title="Academic terms could not be loaded" />}
        {termsLoaded && terms.length === 0 && <EmptyState boxed={false} title="No academic terms yet">An administrator needs to create a term before schedules can be shown.</EmptyState>}
        {(loading || (!termsLoaded && !termsError)) && <Loading label="Loading schedule…" />}
        {!loading && error?.status === 404 && <EmptyState boxed={false} title="No schedule for this term">This student hasn’t been given a schedule in the selected term.</EmptyState>}
        {!loading && error && error.status !== 404 && <ErrorNotice error={error} title="The schedule could not be loaded" onRetry={reload} />}

        {!loading && schedule && (
          <>
            <DaysOffSummary daysOff={schedule.daysOff} />
            <WeeklySchedule sessions={schedule.sessions} />
          </>
        )}
      </div>
    </section>
  )
}

export default StudentScheduleCard
