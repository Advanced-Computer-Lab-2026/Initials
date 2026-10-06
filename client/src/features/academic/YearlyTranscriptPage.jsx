import AcademicTranscript from './AcademicTranscript'
import './academic.css'

// Requirement 55 page: attended-year selection and results, including makeup attempts.
export default function YearlyTranscriptPage({ studentId = 'me', backHref = '/', backLabel = 'Back to records', request }) {
  const progressHref = `/course-progress?studentId=${encodeURIComponent(studentId)}`
  return <main className="academic-page academic-page--print-transcript">
    <a className="academic-back" href={backHref}>&larr; {backLabel}</a>
    <header className="academic-header"><div><p className="academic-eyebrow">University advising</p>
      <h1>Yearly transcript</h1><p>Select an attended year to review your grades and recorded attempts.</p>
    </div><a className="academic-link-button" href={progressHref}>Course progress &rarr;</a></header>
    <AcademicTranscript studentId={studentId} request={request} />
  </main>
}
