import AcademicHistory from './AcademicHistory'
import './academic.css'

// Requirement 54 page: student summary and completed, current, and remaining courses.
export default function CourseProgressPage({ studentId = 'me', backHref = '/', backLabel = 'Back to records', request }) {
  const transcriptHref = `/transcript?studentId=${encodeURIComponent(studentId)}`
  return <main className="academic-page">
    <a className="academic-back" href={backHref}>&larr; {backLabel}</a>
    <header className="academic-header"><div><p className="academic-eyebrow">University advising</p><h1>Course progress</h1>
      <p>Your academic summary and completed, current, and remaining courses.</p></div><a href={transcriptHref} className="academic-link-button">Yearly transcript &rarr;</a></header>
    <AcademicHistory key={studentId} studentId={studentId} request={request} />
  </main>
}
