import { useState } from 'react'
import { EmptyState } from '../../components/ui'
import { useAcademicResource } from './useAcademicResource'
import { AttemptTable, ResourceStatus } from './AcademicShared'
import TranscriptDownload from './TranscriptDownload'

function StudentTranscript({ studentId, request }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const years = useAcademicResource(`${basePath}/academic-years`, request)
  const [selectedYear, setSelectedYear] = useState('')
  const activeYear = years.data?.academicYears.includes(selectedYear) ? selectedYear : ''
  const transcript = useAcademicResource(activeYear ? `${basePath}/transcripts/${encodeURIComponent(activeYear)}` : null, request)

  return (
    <section className="stack" id="transcript" aria-label="Transcript">
      <ResourceStatus resource={years} label="academic years" />

      {years.data && (years.data.academicYears.length === 0
        ? <EmptyState title="No academic years on record">A transcript becomes available after the first year of results is recorded.</EmptyState>
        : (
          <div className="field" style={{ maxWidth: 280 }}>
            <label className="field-label" htmlFor="academic-year">Academic year</label>
            <select id="academic-year" value={activeYear} onChange={(event) => setSelectedYear(event.target.value)}>
              <option value="">Choose a year</option>
              {years.data.academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </div>
        ))}

      {years.data?.academicYears.length > 0 && !activeYear && (
        <EmptyState title="Choose an academic year">Results for that year appear here, including first and second makeup exams.</EmptyState>
      )}

      <ResourceStatus resource={transcript} label="transcript" />

      {transcript.data && (
        <div className="stack" aria-live="polite">
          <div className="panel">
            <div className="panel-header">
              <div><h2>{transcript.data.student.fullName}</h2><p>Academic year {transcript.data.academicYear}</p></div>
              <TranscriptDownload key={`${studentId}-${activeYear}`} transcript={transcript.data} />
            </div>
          </div>
          {transcript.data.terms.length === 0
            ? <EmptyState title="No results for this year yet">Grades appear here once they are recorded.</EmptyState>
            : transcript.data.terms.map((term) => (
              <section key={term.season} aria-label={`${term.season} results`}>
                <h3 className="section-title" style={{ marginBottom: 12 }}>{term.season}</h3>
                <AttemptTable attempts={term.results} showTerm={false} caption={`${term.season} ${transcript.data.academicYear} results`} />
              </section>
            ))}
        </div>
      )}
    </section>
  )
}

// Requirement 55: pick an attended year and see every recorded result for it.
export default function AcademicTranscript({ studentId = 'me', request }) {
  return <StudentTranscript key={studentId} studentId={studentId} request={request} />
}
