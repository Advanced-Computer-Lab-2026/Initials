import { useId, useState } from 'react'
import { EmptyState } from '../../components/ui'
import { useAcademicResource } from './useAcademicResource'
import { AttemptTable, ResourceStatus } from './AcademicShared'
import TranscriptDownload from './TranscriptDownload'

function TranscriptTerms({ transcript }) {
  const [season, setSeason] = useState('Winter')
  const tabsId = useId()
  const seasons = [...new Set(['Winter', 'Spring', ...transcript.terms.map(term => term.season)])]
  const term = transcript.terms.find(term => term.season === season)

  function moveTab(event, index) {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % seasons.length
    else if (event.key === 'ArrowLeft') next = (index + seasons.length - 1) % seasons.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = seasons.length - 1
    else return
    event.preventDefault()
    setSeason(seasons[next])
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus()
  }

  return <div className="transcript-results">
    <div className="sector-view-switch" role="tablist" aria-label="Transcript term">
      {seasons.map((value, index) => <button type="button" role="tab" key={value} id={`${tabsId}-${value}`} aria-controls={`${tabsId}-results`} aria-selected={season === value} tabIndex={season === value ? 0 : -1} onClick={() => setSeason(value)} onKeyDown={event => moveTab(event, index)}>{value}<span>{transcript.terms.find(term => term.season === value)?.results.length || 0}</span></button>)}
    </div>
    <section className="panel transcript-term" role="tabpanel" id={`${tabsId}-results`} aria-labelledby={`${tabsId}-${season}`} tabIndex={0}>
      <header className="sector-toolbar"><h3>{season} results</h3><span>{transcript.academicYear}</span></header>
      {term?.results.length ? <AttemptTable attempts={term.results} showTerm={false} caption={`${season} ${transcript.academicYear} results`} /> : <EmptyState boxed={false} title={`No ${season.toLowerCase()} results yet`}>Grades appear here once they are recorded.</EmptyState>}
    </section>
  </div>
}

function StudentTranscript({ studentId, request, embedded }) {
  const basePath = `students/${encodeURIComponent(studentId)}`
  const years = useAcademicResource(`${basePath}/academic-years`, request)
  const [selectedYear, setSelectedYear] = useState('')
  const activeYear = years.data?.academicYears.includes(selectedYear) ? selectedYear : years.data?.academicYears[0] || ''
  const transcript = useAcademicResource(activeYear ? `${basePath}/transcripts/${encodeURIComponent(activeYear)}` : null, request)

  return (
    <section className="transcript-sheet" id="transcript" aria-label="Transcript">
      <ResourceStatus resource={years} label="academic years" />

      {years.data && (years.data.academicYears.length === 0
        ? <EmptyState title="No academic years on record">A transcript becomes available after the first year of results is recorded.</EmptyState>
        : (
          <div className="transcript-toolbar"><div className="field">
            <label className="field-label" htmlFor="academic-year">Academic year</label>
            <select id="academic-year" value={activeYear} onChange={(event) => setSelectedYear(event.target.value)}>
              {years.data.academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </div>{transcript.data && <><span className="transcript-owner">{!embedded && transcript.data.student.fullName}</span><TranscriptDownload key={`${studentId}-${activeYear}`} transcript={transcript.data} /></>}</div>
        ))}

      {years.data?.academicYears.length > 0 && !activeYear && (
        <EmptyState title="Choose an academic year">Results for that year appear here, including first and second makeup exams.</EmptyState>
      )}

      <ResourceStatus resource={transcript} label="transcript" />

      {transcript.data && <TranscriptTerms key={activeYear} transcript={transcript.data} />}
    </section>
  )
}

export default function AcademicTranscript({ studentId = 'me', request, embedded = false }) {
  return <StudentTranscript key={studentId} studentId={studentId} request={request} embedded={embedded} />
}
