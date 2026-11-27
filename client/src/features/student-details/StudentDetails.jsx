import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useOutletContext, useParams } from 'react-router-dom'
import { fetchStudentDetails } from '../student-workflow/studentWorkflowApi'
import { formatDate } from '../student-workflow/studentFormat'
import { useAuth } from '../../context/AuthContext'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import Icon from '../../components/Icon'
import { studentSections } from './studentSections'
import './AdvisingWorkspace.css'
import './StudentSections.css'
import './StudentSectorPages.css'

const AdvisingInfoCard = lazy(() => import('./AdvisingInfoCard'))
const AdvisingDraftCard = lazy(() => import('./AdvisingDraftCard'))
const BachelorProjectCard = lazy(() => import('./BachelorProjectCard'))
const NormalBachelorSchedule = lazy(() => import('./NormalBachelorSchedule'))
const NormalStudentTabs = lazy(() => import('./NormalStudentTabs'))
const GraduationPlanReview = lazy(() => import('../group-c/PlanReviewsPage').then(module => ({ default: module.PlanView })))
const StudentScheduleSection = lazy(() => import('./StudentScheduleSection'))
const StudentPreferencesView = lazy(() => import('../../components/StudentPreferencesView'))
const AcademicHistory = lazy(() => import('../academic/AcademicHistory'))
const AcademicTranscript = lazy(() => import('../academic/AcademicTranscript'))

function StudentDetails() {
  const { id: studentId, section } = useParams()
  const { user } = useAuth()
  const location = useLocation()
  const { setBreadcrumbs } = useOutletContext() || {}
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const homeUrl = `${base}/students/${encodeURIComponent(studentId)}`
  const returnTo = location.state?.returnTo
  const otherReturnLabels = { '/pending-work': 'Back to pending work', [base + '/schedule-history']: 'Back to schedule history' }
  const returnLabel = otherReturnLabels[returnTo?.split('?')[0]]
  const cameFromList = returnTo && [base + '/students', base + '/student-search'].includes(returnTo.split('?')[0])
  const backUrl = cameFromList || returnLabel ? returnTo : base + '/students'
  const [student, setStudent] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [selectedTerm, setSelectedTerm] = useState(null)
  const heading = useRef(null)
  const [scheduleActionsTarget, setScheduleActionsTarget] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setStudent(previous => previous?.id === studentId ? previous : null)
    setError('')
    fetchStudentDetails(studentId, { summary: true, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setStudent(data) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [studentId, reload])

  useEffect(() => {
    function refresh(event) {
      if (event.detail?.studentId !== studentId) return
      if (event.detail.term) setSelectedTerm({ studentId, ...event.detail.term })
      if (event.detail.saved) setReload(value => value + 1)
    }
    window.addEventListener('bachelor-schedule-changed', refresh)
    return () => window.removeEventListener('bachelor-schedule-changed', refresh)
  }, [studentId])

  const currentStudent = student?.id === studentId ? student : null
  const sections = currentStudent ? studentSections(currentStudent, user) : []
  const tiles = sections.filter(item => item.id !== 'profile' && item.id !== 'advising' && !item.hidden)
  const matchedSection = sections.find(item => item.id === section)
  const activeSection = ['weekly-schedule', 'workflow-history', 'schedule-history'].includes(matchedSection?.id) ? sections.find(item => item.id === 'schedule-overview') : matchedSection
  const term = selectedTerm?.studentId === studentId ? selectedTerm : null
  const returnState = { returnTo }
  const studentName = currentStudent?.fullName
  const sectionTitle = activeSection?.title

  useEffect(() => {
    if (!setBreadcrumbs || !studentName) return
    const listPath = `${base}/students`
    setBreadcrumbs({ pathname: location.pathname, items: [
      { label: 'Students', to: returnTo?.split('?')[0] === listPath ? returnTo : listPath },
      { label: studentName, to: homeUrl, state: { returnTo } },
      ...(section ? [{ label: sectionTitle || 'Student section', to: location.pathname }] : []),
    ] })
    return () => setBreadcrumbs(null)
  }, [setBreadcrumbs, studentName, base, homeUrl, section, sectionTitle, location.pathname, returnTo])

  useEffect(() => {
    window.scrollTo({ top: 0 })
    heading.current?.focus()
    if (studentName) document.title = `${sectionTitle ? sectionTitle + ' · ' : ''}${studentName} · GUC Portal`
  }, [section, studentName, sectionTitle])

  function renderProfile() {
    const fields = [
      ['Academic standing', currentStudent.academicStanding ?? '—'],
      ['Account', currentStudent.accountStatus ?? '—'],
      ['Advisor', currentStudent.advisor ? <>{currentStudent.advisor.name}<small>{currentStudent.advisor.email}</small></> : currentStudent.studentType === 'Normal' ? 'Not applicable' : 'Not assigned'],
      ['Waiting on', currentStudent.blockingStep ?? '—'],
    ]
    return <section className="student-profile-details" aria-labelledby="student-profile-title"><h2 id="student-profile-title">Profile</h2><dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
  }

  function renderSection() {
    switch (section) {
      case 'graduation-plan': return <GraduationPlanReview key={location.search} id={new URLSearchParams(location.search).get('plan')} embedded onReviewed={() => setReload(value => value + 1)} />
      case 'profile': return renderProfile()
      case 'advising': return <AdvisingInfoCard key={studentId} studentId={studentId} overviewOnly hideScheduleStatus initialTermId={term?.id} />
      case 'schedule': return <>
        <section className="panel advising-workspace"><AdvisingDraftCard key={studentId} actionsTarget={scheduleActionsTarget} studentId={studentId} initialTermId={term?.id} projectUrl={`${homeUrl}/bachelor`} preferences={<StudentPreferencesView key={studentId} studentId={studentId} compact />} /></section>
      </>
      case 'preferences': return <StudentPreferencesView key={studentId} studentId={studentId} />
      case 'bachelor': return currentStudent.studentType === 'Normal'
        ? <NormalBachelorSchedule key={studentId} student={currentStudent} onSaved={() => setReload(value => value + 1)} />
        : <section className="panel advising-workspace"><BachelorProjectCard key={studentId} studentId={studentId} initialTermId={term?.id} scheduleUrl={`${homeUrl}/schedule`} /></section>
      case 'course-progress': return <AcademicHistory key={studentId} studentId={studentId} embedded />
      case 'transcript': return <AcademicTranscript key={studentId} studentId={studentId} embedded />
      case 'schedule-overview':
      case 'weekly-schedule':
      case 'workflow-history':
      case 'schedule-history': return <StudentScheduleSection key={`${studentId}-${section}`} studentId={studentId} studentType={currentStudent.studentType} initialTerm={term} initialTab={section === 'schedule-overview' ? 'weekly-schedule' : section} />
      default: return null
    }
  }

  return <div className="page student-sections-page">
    <PageHeader backTo={section ? homeUrl : backUrl} backState={returnState} backLabel={section ? 'Back to student sections' : returnLabel ?? 'Back to students'}
      title={currentStudent ? currentStudent.fullName : 'Student'}
      description={currentStudent && `${currentStudent.studentId} · ${currentStudent.major} · Semester ${currentStudent.currentSemester} · ${currentStudent.studentType} student`}
      actions={currentStudent && <Badge plain>{currentStudent.workflowStatus ?? 'No schedule yet'}</Badge>} />
    {currentStudent && <div className="student-identity-meta">
      <div className="student-contact"><Icon name="mail" /><a href={`mailto:${currentStudent.gucEmail}`} aria-label={`GUC email: ${currentStudent.gucEmail}`}>{currentStudent.gucEmail}</a></div>
      <div className="student-last-updated"><Icon name="clock" /><span>Last updated</span><time dateTime={currentStudent.lastUpdatedAt || undefined}>{formatDate(currentStudent.lastUpdatedAt)}</time></div>
    </div>}
    {error && <ErrorNotice error={error} title="This student could not be loaded" onRetry={() => setReload(value => value + 1)} />}
    {!currentStudent && !error && <Loading label="Loading student…" />}
    {currentStudent && !section && <div className="student-hub">
      <section className="student-overview" aria-label="Student overview">
        {renderProfile()}
        {currentStudent.studentType === 'Advising' && <Suspense fallback={<Loading label="Loading advising information..." />}>
          <AdvisingInfoCard key={studentId} studentId={studentId} overviewOnly hideScheduleStatus initialTermId={term?.id} />
        </Suspense>}
      </section>
      {user?.role === 'administrator' ? <Suspense fallback={<Loading label="Loading student schedule..." />}>
        <StudentScheduleSection key={studentId} studentId={studentId} studentType={currentStudent.studentType} initialTerm={term} />
      </Suspense> : currentStudent.studentType === 'Normal' && user?.role === 'coordinator' ? <Suspense fallback={<Loading label="Loading student scheduling..." />}>
        <NormalStudentTabs key={studentId} student={currentStudent} term={term} onSaved={() => setReload(value => value + 1)} />
      </Suspense> : <nav className={`student-section-tiles${currentStudent.studentType === 'Normal' ? ' student-section-tiles--compact' : ''}`} aria-label="Student sections" style={{ '--student-tile-columns': Math.min(3, tiles.length) }}>
      {tiles.map(item => <Link key={item.id} to={`${homeUrl}/${item.id}`} state={returnState} className="student-section-tile">
        <span className="student-section-tile__icon"><Icon name={item.icon} /></span>
        <span className="student-section-tile__text"><strong>{item.title}</strong>{item.description && <span>{item.description}</span>}</span>
        <Icon name="chevron-right" className="student-section-tile__arrow" />
      </Link>)}
      </nav>}
    </div>}
    {currentStudent && section && (activeSection ? <>
      <header className="student-sector-heading"><span><Icon name={activeSection.icon} /></span><div>
        <h2 ref={heading} tabIndex={-1}>{activeSection.title}</h2>
      </div>{section === 'schedule' && <div className="student-sector-actions" ref={setScheduleActionsTarget} />}</header>
      <div className={`student-sector-content student-sector--${section}`}><Suspense fallback={<Loading label={`Loading ${activeSection.title.toLowerCase()}…`} />}>{renderSection()}</Suspense></div>
    </> : <EmptyState title="Section unavailable">This section is not available for this student or your role. <Link to={homeUrl} state={returnState}>View student sections</Link></EmptyState>)}
  </div>
}

export default StudentDetails
