import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { EmptyState } from '../../components/ui'
import { useAcademicResource } from './useAcademicResource'
import { AttemptTable, CourseCell, ResourceStatus } from './AcademicShared'
import MandatoryCourseCandidates from './MandatoryCourseCandidates'

const countLabel = (count) => `${count} ${count === 1 ? 'course' : 'courses'}`

function History({ history, studentId, request }) {
  const { student, completedCourses, currentCourses, remainingRequirements, otherAttempts } = history
  return (
    <>
      <section className="panel" aria-labelledby="academic-student-heading">
        <div className="panel-header">
          <div><h2 id="academic-student-heading">{student.fullName}</h2><p>{student.studentId} · {student.major}</p></div>
        </div>
        <dl className="stat-row" style={{ borderTop: 0 }}>
          <div><dt>GPA</dt><dd>{student.gpa == null ? 'Not available' : student.gpa.toFixed(2)}</dd></div>
          <div><dt>Completed hours</dt><dd>{student.completedHours}</dd></div>
          <div><dt>Current semester</dt><dd>{student.currentSemester}</dd></div>
          <div><dt>Advisor</dt><dd>{student.advisor?.fullName || 'Not assigned'}{student.advisor?.email && <small>{student.advisor.email}</small>}</dd></div>
        </dl>
      </section>

      <section className="panel" aria-labelledby="completed-heading">
        <div className="panel-header">
          <div><h2 id="completed-heading">Completed courses</h2><p>Open a course to see every attempt.</p></div>
          <span className="muted">{countLabel(completedCourses.length)}</span>
        </div>
        {completedCourses.length === 0 ? <EmptyState boxed={false} title="No completed courses yet" /> :
          completedCourses.map((course) => (
            <details className="disclosure" key={course.id}>
              <summary>
                <strong>{course.code} · {course.name}</strong>
                <span>{course.creditHours} credit hours · {course.attempts.length === 1 ? 'Grade' : 'Grades'} {course.attempts.map((attempt) => attempt.finalGrade ?? 'not available').join(' / ')}</span>
                <Icon name="chevron-right" />
              </summary>
              <div className="disclosure-body"><AttemptTable attempts={course.attempts} caption={`${course.code}: all recorded attempts`} /></div>
            </details>
          ))}
      </section>

      <section className="panel" aria-labelledby="current-heading">
        <div className="panel-header">
          <h2 id="current-heading">Courses this term</h2>
          <span className="muted">{countLabel(currentCourses.length)}</span>
        </div>
        {currentCourses.length === 0 ? <EmptyState boxed={false} title="Not registered for any courses" /> : (
          <DataTable flush>
            <caption>Current registrations</caption>
            <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Term</th></tr></thead>
            <tbody>{currentCourses.map((course) => (
              <tr key={course.id}>
                <CourseCell course={course} />
                <td>{course.creditHours}</td>
                <td>{course.terms.map((term) => `${term.season} ${term.academicYear}`).join(', ')}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
      </section>

      <section className="panel" aria-labelledby="remaining-heading">
        <div className="panel-header">
          <div><h2 id="remaining-heading">Remaining courses</h2><p>What is still needed to graduate, not counting this term’s courses. For electives, the count is how many still have to be chosen.</p></div>
        </div>
        {remainingRequirements.length === 0 ? <EmptyState boxed={false} title="Nothing left beyond this term’s courses" /> : (
          <div className="panel-body">
            {remainingRequirements.map((requirement) => (
              <div key={requirement.key} className="subsection">
                <h3>{requirement.label} <span>· {requirement.remainingCount} remaining</span></h3>
                <DataTable>
                  <caption>{requirement.label}: courses to choose from</caption>
                  <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Prerequisites</th><th scope="col">Offered in</th></tr></thead>
                  <tbody>{requirement.courses.map((course) => (
                    <tr key={course.id}>
                      <CourseCell course={course} />
                      <td>{course.creditHours}</td>
                      <td>{course.prerequisites.length ? course.prerequisites.map((item) => item.code).join(', ') : 'None'}</td>
                      <td>{course.offeringSeasons.join(', ')}</td>
                    </tr>
                  ))}</tbody>
                </DataTable>
              </div>
            ))}
          </div>
        )}
      </section>

      {otherAttempts.length > 0 && (
        <section aria-labelledby="past-heading">
          <h2 className="section-title" id="past-heading">Other attempts</h2>
          <p className="section-note" style={{ marginBottom: 12 }}>Attempts at courses that are not yet completed, such as failed or repeated courses.</p>
          <AttemptTable attempts={otherAttempts} caption="Attempts at courses not yet completed" />
        </section>
      )}

      {history.permissions?.canViewMandatoryCourses === true && <MandatoryCourseCandidates studentId={studentId} request={request} />}
    </>
  )
}

// Requirement 54: student summary, completed, current and remaining courses, and past attempts.
export default function AcademicHistory({ studentId = 'me', request }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const history = useAcademicResource(`${basePath}/history`, request)
  return (
    <>
      <ResourceStatus resource={history} label="course progress" />
      {history.data && <History history={history.data} studentId={studentId} request={request} />}
    </>
  )
}
