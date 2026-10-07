import AcademicRecordsHome from './features/academic/AcademicRecordsHome'
import CourseProgressPage from './features/academic/CourseProgressPage'
import YearlyTranscriptPage from './features/academic/YearlyTranscriptPage'
import Wallet from './pages/Wallet'
import SchedulingPreferences from './pages/SchedulingPreferences'

function App() {
  const studentId = new URLSearchParams(window.location.search).get('studentId') || 'me'
  const backHref = '/?studentId=' + encodeURIComponent(studentId)
  if (window.location.pathname === '/scheduling-preferences') {
    return <><nav aria-label="Student navigation"><a href={backHref}>Academic records</a>{' · '}<a href="/wallet">Wallet</a></nav><SchedulingPreferences /></>
  }
  if (window.location.pathname === '/wallet') {
    return <><nav aria-label="Student navigation"><a href={backHref}>Academic records</a>{' · '}<a href="/scheduling-preferences">Scheduling preferences</a></nav><Wallet /></>
  }
  if (['/course-progress', '/academic-history'].includes(window.location.pathname)) {
    return <CourseProgressPage studentId={studentId} backHref={backHref} />
  }
  if (window.location.pathname === '/transcript') {
    return <YearlyTranscriptPage studentId={studentId} backHref={backHref} />
  }
  return <><nav aria-label="Student navigation"><a href="/wallet">Wallet</a>{' · '}<a href="/scheduling-preferences">Scheduling preferences</a></nav><AcademicRecordsHome studentId={studentId} /></>
}

export default App
