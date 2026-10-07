import { useState } from 'react'
import { useAcademicResource } from './useAcademicResource'
import { ResourceStatus, AttemptTable } from './AcademicShared'
import TranscriptDownload from './TranscriptDownload'

function StudentTranscript({ studentId, request }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const years = useAcademicResource(`${basePath}/academic-years`, request)
  const [selectedYear, setSelectedYear] = useState('')
  const activeYear = years.data?.academicYears.includes(selectedYear) ? selectedYear : ''
  const transcript = useAcademicResource(activeYear ? `${basePath}/transcripts/${encodeURIComponent(activeYear)}` : null, request)
  return <section className="academic-section" id="transcript" aria-labelledby="transcript-heading">
    <p className="academic-eyebrow">Academic records</p><h2 id="transcript-heading">Transcript by academic year</h2>
    <p className="academic-help">View final course grades, including first and second makeup results where recorded.</p>
    <ResourceStatus resource={years} label="attended years" />
    {years.data && (years.data.academicYears.length === 0 ? <p className="academic-empty">No attended academic years are recorded yet.</p> :
      <div className="academic-year-picker"><label htmlFor="academic-year">Attended academic year</label>
        <select id="academic-year" value={activeYear} onChange={event => setSelectedYear(event.target.value)}>
          <option value="">Select an academic year</option>
          {years.data.academicYears.map(year => <option key={year} value={year}>{year}</option>)}
        </select>
      </div>)}
    <ResourceStatus resource={transcript} label="transcript" />
    {transcript.data && <div aria-live="polite">
      <div className="academic-transcript-heading">
        <h3>{transcript.data.student.fullName} · {transcript.data.academicYear}</h3>
        <TranscriptDownload key={`${studentId}-${activeYear}`} basePath={basePath} academicYear={activeYear} request={request} />
      </div>
      {transcript.data.terms.length === 0 ? <p className="academic-empty">No results are available for this attended year yet.</p> :
        transcript.data.terms.map(term => <section className="academic-transcript-term" key={term.season} aria-label={`${term.season} results`}>
          <h3>{term.season}</h3><AttemptTable attempts={term.results} showTerm={false} caption={`${term.season} ${transcript.data.academicYear} results`} />
        </section>)}
    </div>}
  </section>
}

// Requirement 55: attended-year selection and all recorded results for that year.
export default function AcademicTranscript({ studentId = 'me', request }) {
  return <StudentTranscript key={studentId} studentId={studentId} request={request} />
}
