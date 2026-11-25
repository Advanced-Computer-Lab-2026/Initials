import { useEffect, useState } from 'react'
import { useApiQuery } from '../schedule/hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../schedule/components/WeeklySchedule'
import { placementLabel } from '../schedule/utils/groups'
import { Badge, EmptyState, ErrorNotice, Loading, Notice } from '../../components/ui'
import Icon from '../../components/Icon'

function StudentScheduleCard({ studentId, initialTerm = null }) {
  const [selectedTerm, setSelectedTerm] = useState(initialTerm)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    function refresh(event) {
      if (event.detail.studentId !== studentId) return
      setSelectedTerm(event.detail.term)
      setVersion(value => value + 1)
    }
    window.addEventListener('bachelor-schedule-changed', refresh)
    return () => window.removeEventListener('bachelor-schedule-changed', refresh)
  }, [studentId])
  const current = useApiQuery(`/schedule-lookups/students/${studentId}/current-term`)
  const term = selectedTerm || current.data?.term || null
  const { data, error, loading, reload } = useApiQuery(term ? `/students/${studentId}/schedule?termId=${term.id}&version=${version}` : null)
  const schedule = data?.schedule

  return (
    <section className="panel" id="student-weekly-schedule">
      <div className="panel-header">
        <div>
          <h2>{term?.name || 'Weekly schedule'}</h2>
          {term && <p>Semester {current.data?.semester}{!loading && schedule?.studyGroup && ` · ${placementLabel(schedule.studyGroup)}`}</p>}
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
            {schedule.status === 'Draft' && schedule.complete === false && (
              <Notice title="This draft is incomplete, so the student cannot see it">Still to assign: {(schedule.missing || []).join(', ')}.</Notice>
            )}
            {schedule.status === 'Draft' && schedule.complete === true && (
              <Notice title="This draft is complete but not shared yet">The student will see it once it is marked Ready for Student Review.</Notice>
            )}
            {schedule.status === 'Ready for Student Review' && <Notice>The student can see this schedule and review it. It is not final until it is processed.</Notice>}
            {schedule.bachelorProject?.season && <div className="weekly-project-summary"><Badge plain>Bachelor project</Badge><span>{schedule.bachelorProject.season}</span><span>{schedule.courses?.length || 0} accompanying courses</span><span>{schedule.extraHours?.total || 0} extra hours</span></div>}
            {schedule.courses?.length > 0 && <details className="weekly-course-summary"><summary><span className="weekly-course-heading"><Icon name="book" />Courses in this schedule ({schedule.courses.length})</span><span className="weekly-course-toggle"><span className="course-summary-show">View courses</span><span className="course-summary-hide">Hide courses</span><Icon name="chevron-right" /></span></summary><ul>{schedule.courses.map(course => <li key={course.courseOfferingId}><strong>{course.courseCode}</strong><span>{course.courseName}</span><small>{course.creditHours} hours</small></li>)}</ul></details>}
            {schedule.complete !== false && <DaysOffSummary daysOff={schedule.daysOff} />}
            <WeeklySchedule sessions={schedule.sessions} compactEmptyDays />
          </>
        )}
      </div>
    </section>
  )
}

export default StudentScheduleCard
