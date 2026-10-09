import './academic.css'

// Entry for requirement 54: academic summary and course completion progress.
function CourseProgressCard({ studentId }) {
  return <section className="records-card records-progress" aria-labelledby="progress-card-title">
    <span className="records-card-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 5h16v15H4zM8 2v6M16 2v6M4 10h16M8 14l2 2 5-3" /></svg>
    </span>
    <p className="records-card-category">Your study journey</p>
    <h2 id="progress-card-title">Course progress</h2>
    <p>See your academic summary, completed courses with grades, current registrations, and remaining requirements.</p>
    <a className="records-card-link" href={`/course-progress?studentId=${encodeURIComponent(studentId)}`}>View course progress <span aria-hidden="true">&rarr;</span></a>
  </section>
}

// Entry for requirement 55: a transcript for a selected attended academic year.
function YearlyTranscriptCard({ studentId }) {
  return <section className="records-card records-transcript" aria-labelledby="transcript-card-title">
    <span className="records-card-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" /></svg>
    </span>
    <p className="records-card-category">Your results by year</p>
    <h2 id="transcript-card-title">Yearly transcript</h2>
    <p>Choose an attended academic year to view term results, including repeated courses and first and second makeup results.</p>
    <a className="records-card-link" href={`/transcript?studentId=${encodeURIComponent(studentId)}`}>View yearly transcript <span aria-hidden="true">&rarr;</span></a>
  </section>
}

export default function AcademicRecordsHome({ studentId = 'me' }) {
  return <main className="academic-page records-home">
    <header className="records-hero">
      <p className="academic-eyebrow">University advising</p>
      <h1>Your academic records</h1>
      <p>Track your course progress or explore your results, one academic year at a time.</p>
    </header>
    <div className="records-grid">
      <CourseProgressCard studentId={studentId} />
      <YearlyTranscriptCard studentId={studentId} />
    </div>
  </main>
}
