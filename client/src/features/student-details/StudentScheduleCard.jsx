import { useApiQuery } from '../schedule/hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../schedule/components/WeeklySchedule'
import { placementLabel } from '../schedule/utils/groups'
import { sampleSchedule } from '../schedule/advisingSampleSchedule'
import { Badge, EmptyState, ErrorNotice, Loading, Notice } from '../../components/ui'

// Staff's read-only view of one student's weekly schedule (req 31).
// Administrators and coordinators see any student; advisors see advising students. Drafts are included.
// There is no term to choose: it is always the current term, which is the same for every
// student whatever semester they are in. An administrator marks it on the Academic terms page.
//
// `sampleFor` (a student with fullName and studentId) shows the hardcoded sample schedule from
// advisingSampleSchedule.js instead of asking the server for one. The advisor's view of an
// advising student uses it, so it matches what that student sees on their own pages.
function StudentScheduleCard({ studentId, sampleFor = null }) {
  const current = useApiQuery(`/schedule-lookups/students/${studentId}/current-term`)
  const term = current.data?.term ?? null

  const query = useApiQuery(term && !sampleFor ? `/students/${studentId}/schedule?termId=${term.id}` : null)
  const { data, error, loading, reload } = sampleFor
    ? { data: term ? sampleSchedule(sampleFor, term) : null, error: null, loading: false, reload: () => {} }
    : query
  const schedule = data?.schedule

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Weekly schedule</h2>
          {term && <p>{term.name} · semester {current.data.semester}{!loading && schedule && ` · ${placementLabel(schedule.studyGroup)}`}</p>}
        </div>
        {!loading && schedule && <Badge tone={schedule.status === 'Processed' ? 'success' : schedule.status === 'Draft' ? 'neutral' : 'warning'}>{schedule.status === 'Draft' ? (schedule.complete === false ? 'Incomplete draft' : 'Completed draft') : schedule.status}</Badge>}
      </div>

      <div className="panel-body stack">
        {current.loading && <Loading label="Loading the current term…" />}
        {current.error && <ErrorNotice error={current.error} title="The current term could not be loaded" onRetry={current.reload} />}
        {current.data && !term && (
          <EmptyState boxed={false} title="No current term yet">
            An administrator needs to create an academic term and mark it as the current term before a schedule can be shown.
          </EmptyState>
        )}

        {term && loading && <Loading label="Loading schedule…" />}
        {term && !loading && error?.status === 404 && <EmptyState boxed={false} title={`No schedule in ${term.name}`}>This student hasn’t been given a schedule for the current term yet.</EmptyState>}
        {term && !loading && error && error.status !== 404 && <ErrorNotice error={error} title="The schedule could not be loaded" onRetry={reload} />}

        {!loading && schedule && (
          <>
            {/* Req 31: staff see every stage; the student sees it only from Ready for Student Review on. */}
            {schedule.status === 'Draft' && schedule.complete === false && (
              <Notice title="This draft is incomplete, so the student cannot see it">Still to assign: {schedule.missing.join(', ')}.</Notice>
            )}
            {schedule.status === 'Draft' && schedule.complete === true && (
              <Notice title="This draft is complete but not shared yet">The student will see it once it is marked Ready for Student Review.</Notice>
            )}
            {schedule.status === 'Ready for Student Review' && <Notice>The student can see this schedule and review it. It is not final until it is processed.</Notice>}
            <DaysOffSummary daysOff={schedule.daysOff} />
            <WeeklySchedule sessions={schedule.sessions} />
          </>
        )}
      </div>
    </section>
  )
}

export default StudentScheduleCard
