import { useAcademicResource } from './useAcademicResource'
import { ResourceStatus, AttemptTable } from './AcademicShared'
import MandatoryCourseCandidates from './MandatoryCourseCandidates'

function History({ history, studentId, request }) {
  const { student, completedCourses, currentCourses, remainingRequirements, otherAttempts } = history
  return <>
    <section className="academic-summary" aria-labelledby="academic-student-heading">
      <div><p className="academic-eyebrow">Student overview</p><h2 id="academic-student-heading">{student.fullName}</h2>
        <p>{student.studentId} · {student.major}</p></div>
      <dl>
        <div><dt>GPA</dt><dd>{student.gpa == null ? 'Not available' : student.gpa.toFixed(2)}</dd></div>
        <div><dt>Completed hours</dt><dd>{student.completedHours}</dd></div>
        <div><dt>Current semester</dt><dd>{student.currentSemester}</dd></div>
        <div><dt>Assigned advisor</dt><dd>{student.advisor?.fullName || 'Not assigned'}
          {student.advisor?.email && <span>{student.advisor.email}</span>}</dd></div>
      </dl>
    </section>
    <section className="academic-section" aria-labelledby="completed-heading">
      <div className="academic-section-heading"><h2 id="completed-heading">Completed courses</h2><span>{completedCourses.length} courses</span></div>
      {completedCourses.length === 0 ? <p className="academic-empty">No completed courses yet.</p> :
        completedCourses.map(course => <details className="academic-course" key={course.id}>
          <summary><strong>{course.code} — {course.name}</strong><span>{course.creditHours} credit hours · Grades: {
            course.attempts.map(attempt => attempt.finalGrade ?? 'Not available').join(' / ')
          }</span></summary>
          <AttemptTable attempts={course.attempts} caption={`${course.code}: all recorded attempts`} />
        </details>)}
    </section>
    <section className="academic-section" aria-labelledby="current-heading">
      <div className="academic-section-heading"><h2 id="current-heading">Current courses</h2><span>{currentCourses.length} courses</span></div>
      {currentCourses.length === 0 ? <p className="academic-empty">No current registrations.</p> :
        <div className="academic-table-scroll"><table><caption>Current registrations</caption>
          <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Term</th></tr></thead>
          <tbody>{currentCourses.map(course => <tr key={course.id}><td><strong>{course.code}</strong><span>{course.name}</span></td>
            <td>{course.creditHours}</td><td>{course.terms.map(term => `${term.season} ${term.academicYear}`).join(', ')}</td></tr>)}</tbody>
        </table></div>}
    </section>
    <section className="academic-section" aria-labelledby="remaining-heading">
      <h2 id="remaining-heading">Remaining courses</h2>
      <p className="academic-help">Current registrations appear above. Elective groups show how many choices remain.</p>
      {remainingRequirements.length === 0 ? <p className="academic-empty">No additional courses remain beyond your current registrations.</p> :
        remainingRequirements.map(requirement => <div key={requirement.key} className="academic-requirement">
          <h3>{requirement.label} <span>— {requirement.remainingCount} remaining</span></h3>
          <div className="academic-table-scroll"><table><caption>{requirement.label}: curriculum choices</caption>
            <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Prerequisites</th><th scope="col">Offering season</th></tr></thead>
            <tbody>{requirement.courses.map(course => <tr key={course.id}>
              <td><strong>{course.code}</strong><span>{course.name}</span></td><td>{course.creditHours}</td>
              <td>{course.prerequisites.length ? course.prerequisites.map(item => item.code).join(', ') : 'None'}</td>
              <td>{course.offeringSeasons.join(', ')}</td>
            </tr>)}</tbody>
          </table></div>
        </div>)}
    </section>
    {otherAttempts.length > 0 && <section className="academic-section" aria-labelledby="past-heading">
      <h2 id="past-heading">Other past attempts</h2><p className="academic-help">Recorded attempts for courses not yet counted as completed.</p>
      <AttemptTable attempts={otherAttempts} caption="Other past attempts, including failed and repeated courses" />
    </section>}
    {history.permissions?.canViewMandatoryCourses === true && <MandatoryCourseCandidates studentId={studentId} request={request} />}
  </>
}

// Requirement 54: student summary, completed/current/remaining courses, and past attempts.
export default function AcademicHistory({ studentId = 'me', request }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const history = useAcademicResource(`${basePath}/history`, request)
  return <>
    <ResourceStatus resource={history} label="academic history" />
    {history.data && <History history={history.data} studentId={studentId} request={request} />}
  </>
}
