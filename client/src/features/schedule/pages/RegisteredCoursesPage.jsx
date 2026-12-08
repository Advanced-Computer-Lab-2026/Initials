import { TermPicker } from '../components/ScheduleLayout'
import DataTable from '../../../components/DataTable'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsTerm, PageHeader } from '../components/ui'
import { SESSION_TYPES, TYPE_LABEL } from '../utils/time'
import { placementLabel } from '../utils/groups'

const TYPE_ACCENT = {
  lecture: 'border-lecture text-lecture',
  tutorial: 'border-tutorial text-tutorial',
  lab: 'border-lab text-lab',
};

function CourseDetails({ offeringId }) {
  const { studentId, termId } = useScheduleSession();
  const path = studentId && termId ? `/students/${studentId}/registered-courses/${offeringId}?termId=${termId}` : null;
  const { data, error, loading, reload } = useApiQuery(path);

  if (loading && !data) return <LoadingBlock label="Loading course details" />;
  if (error) return <ErrorNotice error={error} onRetry={reload} />;

  const details = data?.courseDetails;
  if (!details) return null;

  return (
    <article className="rounded-lg border border-line bg-surface" aria-labelledby="course-details-title">
      <header className="border-b border-line px-5 py-4">
        <p className="text-sm font-semibold text-brand">{details.courseCode}</p>
        <h2 id="course-details-title" className="text-lg font-bold text-ink">
          {details.courseName}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {details.creditHours} credit hours, {placementLabel(details.studyGroup).toLowerCase()}
        </p>
      </header>

      <div className="divide-y divide-line">
        {SESSION_TYPES.map((type) => {
          const sessions = details.sessions?.[type] ?? [];
          return (
            <section key={type} className="px-5 py-4">
              <h3 className={`text-sm font-bold ${TYPE_ACCENT[type]}`}>{TYPE_LABEL[type]}</h3>

              {sessions.length === 0 ? (
                <p className="mt-2 text-sm text-muted">This course has no {TYPE_LABEL[type].toLowerCase()} sessions.</p>
              ) : (
                <dl className="mt-3 space-y-3">
                  {sessions.map((session) => (
                    <div key={session.id} className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-1 text-sm">
                      <dt className="text-muted">Day</dt>
                      <dd className="font-medium">{session.day}</dd>
                      <dt className="text-muted">Time</dt>
                      <dd className="font-medium tabular-nums">
                        {session.startTime}–{session.endTime}
                      </dd>
                      <dt className="text-muted">Location</dt>
                      <dd className="font-medium">{session.room}</dd>
                      <dt className="text-muted">{type === 'lecture' ? 'Group' : 'Tutorial'}</dt>
                      <dd className="font-medium">{session.groupNumber}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          );
        })}
      </div>
    </article>
  );
}

export default function RegisteredCoursesPage() {
  const { offeringId } = useParams();
  const navigate = useNavigate();
  const { studentId, termId, term } = useScheduleSession();

  const path = studentId && termId ? `/students/${studentId}/registered-courses?termId=${termId}` : null;
  const { data, error, loading, reload } = useApiQuery(path);

  const registered = data?.registeredCourses;
  const { data: projectData } = useApiQuery(studentId && termId ? '/course-projects' : null);
  const projectOfferings = new Set((projectData?.projects || []).map(project => project.courseOffering?._id));
  const header = <>
    <PageHeader title="Registered courses" description={registered
      ? `${placementLabel(registered.studyGroup)}. Select a course to view its sessions.`
      : 'View your courses and their scheduled sessions.'} />
    <div className="mb-4"><TermPicker /></div>
  </>;

  if (!studentId || !termId) return <>{header}<NeedsTerm /></>;
  if (loading && !data) return <>{header}<LoadingBlock label="Loading registered courses" /></>;
  if (error?.status === 404) return <>{header}<EmptyState title="No registered courses this term">
    Your courses will appear here once your schedule for {term?.name ?? 'this term'} is processed.
  </EmptyState></>;
  if (error) return <>{header}<ErrorNotice error={error} onRetry={reload} /></>;
  if (!registered) return header;

  return (
    <>
      {header}
      <div className={`grid gap-4 ${offeringId ? 'lg:grid-cols-2 lg:items-stretch' : ''}`}>
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <DataTable flush>
            <thead className="bg-paper/60 text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Course</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Credit hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {registered.courses.map((course) => {
                const selected = course.courseOfferingId === offeringId;
                return (
                  <tr
                    key={course.courseOfferingId}
                    className={`cursor-pointer ${selected ? 'bg-brand-soft' : 'hover:bg-paper'}`}
                    onClick={() => navigate(`/student/courses/${course.courseOfferingId}`)}
                  >
                    <td className="px-4 py-3">
                      <Link
                        to={`/student/courses/${course.courseOfferingId}`}
                        className="font-semibold text-brand hover:underline"
                        aria-current={selected ? 'true' : undefined}
                        onClick={(event) => event.stopPropagation()}
                      >
                        {course.courseCode}
                      </Link>
                      <p className="text-muted">{course.courseName}</p>
                      {projectOfferings.has(course.courseOfferingId) && <Link
                        to={'/student/projects?course=' + encodeURIComponent(course.courseOfferingId)}
                        className="mt-1 inline-flex font-medium text-brand underline underline-offset-2"
                        aria-label={'Open project for ' + course.courseName}
                        onClick={event => event.stopPropagation()}
                      >View project</Link>}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{course.creditHours}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-line bg-paper/60">
              <tr>
                <th scope="row" className="px-4 py-3 font-semibold">
                  Total registered credit hours
                </th>
                <td className="px-4 py-3 text-right text-base font-bold tabular-nums">
                  {registered.totalCreditHours}
                </td>
              </tr>
            </tfoot>
          </DataTable>
        </div>

        {offeringId && <CourseDetails key={offeringId} offeringId={offeringId} />}
      </div>
    </>
  );
}
