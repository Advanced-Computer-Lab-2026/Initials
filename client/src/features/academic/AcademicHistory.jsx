import { useState } from 'react'
import Pagination from '../../components/Pagination'
import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { EmptyState } from '../../components/ui'
import { useAcademicResource } from './useAcademicResource'
import { AttemptTable, CourseCell, ResourceStatus } from './AcademicShared'
import MandatoryCourseCandidates from './MandatoryCourseCandidates'

const countLabel = (count) => `${count} ${count === 1 ? 'course' : 'courses'}`

function RemainingCourses({ requirements }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)
  const courses = requirements.flatMap(requirement => requirement.courses.map(course => ({ requirement, course })))
  const currentPage = Math.min(page, Math.max(1, Math.ceil(courses.length / pageSize)))
  const visibleCourses = courses.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const visibleGroups = requirements.map(requirement => ({
    ...requirement,
    courses: visibleCourses.filter(item => item.requirement.key === requirement.key).map(item => item.course),
  })).filter(requirement => requirement.courses.length > 0 || courses.length === 0)

  return <>
    <div className="panel-body">
      {visibleGroups.map((requirement) => (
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
    <Pagination page={currentPage} pageSize={pageSize} pageSizes={[5, 10, 20]} totalItems={courses.length} noun="courses"
      onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
  </>
}

function CompletedCourses({ courses }) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)
  const [expandedId, setExpandedId] = useState(null)
  const currentPage = Math.min(page, Math.max(1, Math.ceil(courses.length / pageSize)))
  const visible = courses.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  return <>
    <DataTable flush><caption>Completed courses and recorded attempts</caption>
      <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Grades</th><th scope="col">Attempts</th></tr></thead>
      <tbody>{visible.flatMap(course => [
        <tr key={course.id}><CourseCell course={course} /><td>{course.creditHours}</td><td>{course.attempts.map(attempt => attempt.finalGrade ?? 'Not available').join(' / ')}</td><td><button type="button" className="academic-attempt-button" aria-label={`${expandedId === course.id ? 'Hide' : 'View'} attempts for ${course.code}`} aria-expanded={expandedId === course.id} onClick={() => setExpandedId(expandedId === course.id ? null : course.id)}><Icon name="chevron-right" /><span>{course.attempts.length} {course.attempts.length === 1 ? 'attempt' : 'attempts'}</span></button></td></tr>,
        ...(expandedId === course.id ? [<tr key={`${course.id}-attempts`} className="academic-attempt-row"><td colSpan={4}><AttemptTable attempts={course.attempts} caption={`${course.code}: all recorded attempts`} /></td></tr>] : []),
      ])}</tbody>
    </DataTable>
    <Pagination page={currentPage} pageSize={pageSize} pageSizes={[5, 10, 20]} totalItems={courses.length} noun="courses" onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
  </>
}

function History({ history, studentId, request, embedded }) {
  const { student, completedCourses, currentCourses, remainingRequirements, otherAttempts } = history
  const [view, setView] = useState('current')
  const views = [['current', 'This term', currentCourses.length], ['completed', 'Completed', completedCourses.length], ['remaining', 'Remaining', remainingRequirements.reduce((total, item) => total + item.remainingCount, 0)], ['attempts', 'Other attempts', otherAttempts.length], ...(history.permissions?.canViewMandatoryCourses ? [['mandatory', 'Required courses']] : [])]
  return (
    <div className="course-progress-sheet">
      <section className={`panel academic-summary${!embedded ? ' academic-summary-inline' : ''}`} aria-label="Academic summary">
        {!embedded && <div className="panel-header"><div><h2>{student.fullName}</h2><p>{student.studentId} · {student.major}</p></div></div>}
        <dl className="stat-row" style={{ borderTop: 0 }}>
          <div><dt>GPA</dt><dd>{student.gpa == null ? 'Not available' : student.gpa.toFixed(2)}</dd></div>
          <div><dt>Completed hours</dt><dd>{student.completedHours}</dd></div>
          <div><dt>Current semester</dt><dd>{student.currentSemester}</dd></div>
          <div><dt>Advisor</dt><dd>{student.advisor?.fullName || 'Not assigned'}{student.advisor?.email && <small>{student.advisor.email}</small>}</dd></div>
        </dl>
      </section>

      <nav className="sector-view-switch" aria-label="Course progress views">{views.map(([id, label, count]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}{count !== undefined && <span>{count}</span>}</button>)}</nav>
      {view === 'current' && <section className="panel" aria-labelledby="current-heading">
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
      </section>}

      {view === 'completed' && <section className="panel" aria-labelledby="completed-heading">
        <div className="panel-header">
          <h2 id="completed-heading">Completed courses</h2>
          <span className="muted">{countLabel(completedCourses.length)}</span>
        </div>
        {completedCourses.length === 0 ? <EmptyState boxed={false} title="No completed courses yet" /> :
          <CompletedCourses courses={completedCourses} />}
      </section>}

      {view === 'remaining' && <section className="panel" aria-labelledby="remaining-heading">
        <div className="panel-header">
          <h2 id="remaining-heading">Remaining courses</h2>
        </div>
        {remainingRequirements.length === 0 ? <EmptyState boxed={false} title="Nothing left beyond this term’s courses" /> : (
          <RemainingCourses requirements={remainingRequirements} />
        )}
      </section>}

      {view === 'attempts' && <section className="panel" aria-labelledby="past-heading">
        <div className="panel-header"><h2 id="past-heading">Other attempts</h2><span className="muted">{otherAttempts.length} attempts</span></div>
        {otherAttempts.length ? <AttemptTable attempts={otherAttempts} caption="Attempts at courses not yet completed" /> : <EmptyState boxed={false} title="No other attempts" />}
      </section>}

      {view === 'mandatory' && history.permissions?.canViewMandatoryCourses === true && <MandatoryCourseCandidates studentId={studentId} request={request} />}
    </div>
  )
}

export default function AcademicHistory({ studentId = 'me', request, embedded = false }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const history = useAcademicResource(`${basePath}/history`, request)
  return (
    <>
      <ResourceStatus resource={history} label="course progress" />
      {history.data && <History history={history.data} studentId={studentId} request={request} embedded={embedded} />}
    </>
  )
}
