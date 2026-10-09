import { useState } from 'react'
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
  buttonSecondary,
} from '../components/ui'
import { downloadSchedulePdf } from '../utils/downloadSchedulePdf'
import { placementLabel } from '../utils/groups'
import { isAdvisingStudent, sampleSchedule } from '../advisingSampleSchedule'

// Req 31: view my current weekly schedule.
// Req 49: download or print my processed schedule.
export default function MySchedulePage() {
  const { studentId, termId, term } = useScheduleSession();
  const { user } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(null);

  // Advising students see a hardcoded sample schedule; see advisingSampleSchedule.js.
  const useSample = isAdvisingStudent(user);
  // The sample's stage is picked from the student ID, which the sign-in response does not carry.
  const profile = useApiQuery(useSample ? '/auth/me' : null);
  const sampleUser = { ...user, studentId: profile.data?.user?.studentId };
  const path = !useSample && studentId && termId ? `/students/${studentId}/schedule?termId=${termId}` : null;
  const query = useApiQuery(path);
  const { data, error, loading, reload } = useSample
    ? { data: profile.data ? sampleSchedule(sampleUser, term) : null, error: profile.error, loading: profile.loading, reload: profile.reload }
    : query;

  if (!studentId || !termId) return <NeedsTerm />;

  if (loading && !data) return <LoadingBlock label="Loading your schedule" />;

  if (error?.status === 404) {
    return (
      <>
        <PageHeader title="My schedule" />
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

  if (error) return <ErrorNotice error={error} onRetry={reload} />;

  const schedule = data?.schedule;
  if (!schedule) return null;

  // Req 31: an advising student sees their schedule only once it is Ready for Student Review.
  if (schedule.visibleToStudent === false) {
    return (
      <>
        <PageHeader title="My schedule" />
        <EmptyState title="No schedule to review yet">
          Your advisor is still preparing your schedule for {term?.name ?? 'this term'}. It appears here once they mark it ready for your review.
        </EmptyState>
      </>
    );
  }

  // The API only returns processed schedules, but check anyway.
  const canExport = schedule.status === 'Processed';

  async function handleDownload() {
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadSchedulePdf(schedule);
    } catch (exportError) {
      console.error(exportError);
      setDownloadError(new Error('The PDF could not be created. Try printing instead.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    // "print-fit" scales the page down when printing so the week fits on one sheet.
    <div className="print-fit">
      <PageHeader
        title="My schedule"
        description={[
          schedule.student.fullName + (schedule.student.studentId ? ` (${schedule.student.studentId})` : ''),
          schedule.term.name,
          placementLabel(schedule.studyGroup),
        ].filter(Boolean).join(', ')}
        actions={
          canExport && (
            <div className="flex flex-wrap gap-2 print:hidden">
              <button type="button" className={buttonSecondary} onClick={() => window.print()}>
                Print
              </button>
              <button type="button" className={buttonPrimary} onClick={handleDownload} disabled={downloading}>
                {downloading ? 'Preparing PDF…' : 'Download PDF'}
              </button>
            </div>
          )
        }
      />

      {downloadError && (
        <div className="mb-4 print:hidden">
          <Notice tone="error">{downloadError.message}</Notice>
        </div>
      )}

      {schedule.status === 'Ready for Student Review' && (
        <div className="mb-4 print:hidden">
          <Notice title="Ready for your review">Your advisor has finished this schedule. It is not final yet: you can print or download it once it has been processed.</Notice>
        </div>
      )}

      <div className="mb-4">
        <DaysOffSummary daysOff={schedule.daysOff} />
      </div>

      <WeeklySchedule sessions={schedule.sessions} />
    </div>
  );
}
