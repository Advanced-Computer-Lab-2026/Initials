import AcademicRecordsHome from './features/academic/AcademicRecordsHome'
import CourseProgressPage from './features/academic/CourseProgressPage'
import YearlyTranscriptPage from './features/academic/YearlyTranscriptPage'

function App() {
  const studentId = new URLSearchParams(window.location.search).get('studentId') || 'me'
  const backHref = '/?studentId=' + encodeURIComponent(studentId)
  if (['/course-progress', '/academic-history'].includes(window.location.pathname)) {
    return <CourseProgressPage studentId={studentId} backHref={backHref} />
  }
  if (window.location.pathname === '/transcript') {
    return <YearlyTranscriptPage studentId={studentId} backHref={backHref} />
  }
  return <AcademicRecordsHome studentId={studentId} />
}

export default App
