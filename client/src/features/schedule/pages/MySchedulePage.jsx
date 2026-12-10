import { useState } from 'react'
import { Link } from 'react-router-dom'
import { dateTimeLabel, timeLabel } from '../../evaluations/cairoFormat'
import { useAuth } from '../../../context/AuthContext'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import {
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  NeedsTerm,
  Notice,
  PageHeader,
  buttonPrimary,
} from '../components/ui'
import { downloadSchedulePdf } from '../utils/downloadSchedulePdf'
import { placementLabel } from '../utils/groups'
import { TermPicker } from '../components/ScheduleLayout'

export default function MySchedulePage() {
  const { studentId, termId, term } = useScheduleSession();
  const { user } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(null);

  const path = studentId && termId ? `/students/${studentId}/schedule?termId=${termId}` : null;
  const { data, error, loading, reload } = useApiQuery(path);

  if (!studentId || !termId) return <><PageHeader title="My schedule" actions={<TermPicker />} /><NeedsTerm /></>;

  if (loading && !data) return <><PageHeader title="My schedule" actions={<TermPicker />} /><LoadingBlock label="Loading your schedule" /></>;

  if (error?.status === 404) {
    return (
      <>
        <PageHeader title="My schedule" actions={<TermPicker />} />
        {user.studentType === 'Advising' ? (
          <EmptyState title="No schedule to review yet">
            Your schedule for {term?.name ?? 'this term'} appears here once your advisor marks it
            ready for your review.
          </EmptyState>
        ) : (
          <EmptyState title="No schedule for this term yet">
            You haven't been placed in a schedule group for {term?.name ?? 'this term'}. Your schedule
            appears here once a coordinator assigns you to a group.
          </EmptyState>
        )}
      </>
    );
  }

  if (error) return <><PageHeader title="My schedule" actions={<TermPicker />} /><ErrorNotice error={error} onRetry={reload} /></>;

  const schedule = data?.schedule;
  if (!schedule) return <><PageHeader title="My schedule" actions={<TermPicker />} /><ErrorNotice error="The schedule could not be displayed. Refresh to check the latest information." onRetry={reload} /></>;

  if (schedule.visibleToStudent === false) {
    return (
      <>
        <PageHeader title="My schedule" actions={<TermPicker />} />
        <EmptyState title="No schedule to review yet">
          Your advisor is still preparing your schedule for {term?.name ?? 'this term'}. It appears here once they mark it ready for your review.
        </EmptyState>
      </>
    );
  }

  const canExport = schedule.status === 'Processed';

  async function handleDownload() {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadSchedulePdf(schedule);
    } catch (exportError) {
      console.error(exportError);
      setDownloadError(new Error('The PDF could not be created. Please try downloading again.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="print-fit my-schedule-page">
      <PageHeader
        title="My schedule"
        description={[
          schedule.student.fullName + (schedule.student.studentId ? ` (${schedule.student.studentId})` : ''),
          schedule.term.name,
          schedule.studyGroup ? placementLabel(schedule.studyGroup) : 'Individual schedule',
        ].filter(Boolean).join(', ')}
        actions={<TermPicker />}
      />

      {downloadError && (
        <div className="mb-4 print:hidden">
          <Notice tone="error">{downloadError.message}</Notice>
        </div>
      )}

      <div className="schedule-summary-bar">
        <DaysOffSummary daysOff={schedule.daysOff} />
        {schedule.status === 'Ready for Student Review' && <span className="schedule-review-status print:hidden" role="status" title="Awaiting final processing"><span aria-hidden="true" />Ready for review</span>}
        {canExport && <button type="button" className={`${buttonPrimary} schedule-download-action print:hidden`} onClick={handleDownload} disabled={downloading}>{downloading ? 'Preparing PDF…' : 'Download PDF'}</button>}
      </div>

      {schedule.bachelorProject?.season && <Notice title="Bachelor project">{schedule.bachelorProject.season}</Notice>}
      {schedule.projectEvaluations?.length > 0 && <section className="panel panel-body mb-4" aria-label="Project evaluations">
        <h2>Project evaluations</h2>
        <ul>{schedule.projectEvaluations.map(evaluation => <li key={evaluation.id}>
          <Link to={evaluation.link}>{evaluation.course.courseCode} · {evaluation.title}</Link>
          {' · '}{dateTimeLabel(evaluation.start)}–{timeLabel(evaluation.end)} Cairo time · {evaluation.room}
        </li>)}</ul>
      </section>}
      <WeeklySchedule sessions={schedule.sessions} />
    </div>
  );
}
