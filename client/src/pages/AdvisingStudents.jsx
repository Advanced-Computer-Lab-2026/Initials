import AdvisingInfoCard from '../features/student-details/AdvisingInfoCard'
import { useAuth } from '../context/AuthContext'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import '../features/student-details/StudentSections.css'
import '../features/student-details/StudentSectorPages.css'
import '../styles/AdvisorPortal.css'
import '../features/student-details/AdvisingWorkspace.css'
import StudentPreferencesView from '../components/StudentPreferencesView'
const Draft = lazy(() => import('../features/student-details/AdvisingDraftCard'))
const Project = lazy(() => import('../features/student-details/BachelorProjectCard'))
const Progress = lazy(() => import('../features/academic/AcademicHistory'))
const Transcript = lazy(() => import('../features/academic/AcademicTranscript'))
const Schedule = lazy(() => import('../features/student-details/StudentScheduleSection'))
import { API_BASE_URL, authHeader } from '../api/axios'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'
import Pagination from '../components/Pagination'
import Icon from '../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

const emptyFilters = { advisor: '', major: '', advisingReason: '', scheduleStatus: '', pendingRequestType: '' }
const emptyOptions = { advisors: [], majors: [], advisingReasons: [], scheduleStatuses: [], pendingRequestTypes: [] }
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const studentSections = [
  { id: 'schedule', title: 'Build schedule', icon: 'calendar' },
  { id: 'bachelor', title: 'Bachelor project', icon: 'book' },
  { id: 'course-progress', title: 'Course progress', icon: 'layers' },
  { id: 'transcript', title: 'Transcript', icon: 'records' },
  { id: 'schedule-overview', title: 'Schedule', icon: 'grid' },
]

function formatUpdatedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date)
}

function StudentView({ studentId, section }) {
  const location = useLocation()
  const { setBreadcrumbs } = useOutletContext() || {}
  const pageRef = useRef(null)
  const [scheduleActionsTarget, setScheduleActionsTarget] = useState(null)
  const activeSection = studentSections.find(item => item.id === section)
  const sharedPlanningSection = section === 'schedule' || section === 'bachelor'
  const studentUrl = `/advisor/students/${encodeURIComponent(studentId)}`
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!student || !setBreadcrumbs) return undefined
    setBreadcrumbs({ pathname: location.pathname, items: [
      { label: 'Advising students', to: `/advisor/students` },
      { label: student.fullName, to: `${studentUrl}` },
      ...(section ? [{ label: activeSection?.title || 'Student section', to: location.pathname }] : []),
    ] })
    return () => setBreadcrumbs(null)
  }, [student, section, activeSection, studentUrl, location.pathname, setBreadcrumbs])

  useEffect(() => {
    window.scrollTo({ top: 0 })
    const heading = pageRef.current?.querySelector('h1')
    heading?.setAttribute('tabindex', '-1')
    heading?.focus({ preventScroll: true })
  }, [section, student?.fullName])

  useEffect(() => {
    const controller = new AbortController()
    async function loadDetails() {
      setLoading(true); setError(''); setStudent(null)
      try {
        const response = await fetch(`${API_BASE_URL}/advisor/students/${encodeURIComponent(studentId)}`, { headers: authHeader(), signal: controller.signal })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Check your connection and try again.')
        setStudent(data.student)
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadDetails()
    return () => controller.abort()
  }, [studentId, reload])

  return (
    <div className={sharedPlanningSection ? 'page student-sections-page' : 'page advisor-portal'} ref={pageRef}>
      <Link className="back-link" to={`${section ? studentUrl : '/advisor/students'}`} state={location.state}>
        <Icon name="arrow-left" />{section ? `Back to ${student?.fullName || 'student'}` : 'Back to advising students'}
      </Link>
      <PageHeader
        title={sharedPlanningSection ? student?.fullName || 'Student' : section ? activeSection?.title || 'Student section' : student?.fullName || 'Student'}
        description={student && (sharedPlanningSection
          ? [student.studentId, student.major, student.currentSemester && `Semester ${student.currentSemester}`, 'Advising student'].filter(Boolean).join(' \u00b7 ')
          : [section && student.fullName, student.studentId, student.major].filter(Boolean).join(' \u00b7 '))}
        actions={student && section !== 'schedule' && <Badge plain>{student.workflowStatus || 'No schedule yet'}</Badge>}
      />

      {student && sharedPlanningSection && <>
        <div className="student-identity-meta">
          <div className="student-contact"><Icon name="mail" /><a href={`mailto:${student.email}`}>{student.email}</a></div>
          <div className="student-last-updated"><Icon name="clock" /><span>Last updated</span><time dateTime={student.workflowUpdatedAt || undefined}>{formatUpdatedAt(student.workflowUpdatedAt)}</time></div>
        </div>
        <header className="student-sector-heading">
          <span><Icon name={activeSection.icon} /></span><div><h2>{activeSection.title}</h2></div>
          {section === 'schedule' && <div className="student-sector-actions" ref={setScheduleActionsTarget} />}
        </header>
      </>}

      {loading ? <Loading label="Loading student…" />
        : error ? <ErrorNotice error={error} title="This student could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !student ? <EmptyState title="Student not found">This student is no longer in the advising list.</EmptyState>
        : section ? (
          !activeSection ? <EmptyState title="Section not found">Return to the student page and choose a section.</EmptyState> :
          <div className={`student-sector-content student-sector--${section}`}>
            <Suspense fallback={<Loading label={`Loading ${activeSection.title.toLowerCase()}…`} />}>
              {section === 'schedule' && <section className="panel advising-workspace"><Draft actionsTarget={scheduleActionsTarget} studentId={student._id} projectUrl={`${studentUrl}/bachelor`} preferences={<StudentPreferencesView studentId={student._id} compact />} /></section>}
              {section === 'bachelor' && <section className="panel advising-workspace"><Project studentId={student._id} scheduleUrl={`${studentUrl}/schedule`} /></section>}
              {section === 'course-progress' && <Progress studentId={student._id} embedded />}
              {section === 'transcript' && <Transcript studentId={student._id} embedded />}
              {section === 'schedule-overview' && <Schedule studentId={student._id} studentType="Advising" />}
            </Suspense>
          </div>
        ) : (
          <div className="stack">
            <section className="panel">
              <div className="panel-header"><h2>Profile</h2></div>
              <div className="panel-body">
                <dl className="detail-grid">
                  <div><dt>Student ID</dt><dd>{student.studentId || '—'}</dd></div>
                  <div><dt>GUC email</dt><dd>{student.email || '—'}</dd></div>
                  <div><dt>Major</dt><dd>{student.major || '—'}</dd></div>
                  <div><dt>Advisor</dt><dd>{student.assignedAdvisor?.fullName || 'Not assigned'}{student.assignedAdvisor?.email && <small>{student.assignedAdvisor.email}</small>}</dd></div>
                  <div><dt>Advising reason</dt><dd>{student.advisingReason || '—'}</dd></div>
                  <div><dt>Schedule status</dt><dd>{student.scheduleStatus || '—'}</dd></div>
                  <div><dt>Pending request</dt><dd>{student.pendingRequestType || 'None'}</dd></div>
                  <div><dt>Waiting on</dt><dd>{student.blockingStep || 'Nothing'}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatUpdatedAt(student.workflowUpdatedAt)}</dd></div>
                </dl>
              </div>
            </section>
            {student._id && <AdvisingInfoCard studentId={student._id} overviewOnly />}
            {student._id && <>
              <nav className="student-section-tiles" aria-label="Student sections" style={{'--student-tile-columns':3}}>{studentSections.map(item => <Link key={item.id} className="student-section-tile" to={`${studentUrl}/${item.id}`} state={location.state}><span className="student-section-tile__icon"><Icon name={item.icon}/></span><span className="student-section-tile__text"><strong>{item.title}</strong></span><Icon name="chevron-right" className="student-section-tile__arrow"/></Link>)}</nav>
            </>}
          </div>
        )}
    </div>
  )
}

function AdvisingStudents() {
  const { user } = useAuth()
  const { studentId, section } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [filterOptions, setFilterOptions] = useState(emptyOptions)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)

  useEffect(() => {
    if (studentId) return undefined
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (search.trim()) params.set('studentSearchQuery', search.trim())
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()) })

    async function loadStudents() {
      setLoading(true); setError('')
      try {
        const suffix = params.size ? `?${params.toString()}` : ''
        const response = await fetch(`${API_BASE_URL}/advisor/students${suffix}`, { headers: authHeader(), signal: controller.signal })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Check your connection and try again.')
        setStudents(data.students || [])
        setFilterOptions(data.filterOptions || emptyOptions)
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadStudents()
    return () => controller.abort()
  }, [search, filters, reload, studentId])

  useEffect(() => { setPage(1) }, [search, filters])

  if (studentId) return <StudentView key={studentId} studentId={studentId} section={section} />

  const plain = (values) => values.map((value) => ({ value, text: value }))
  const fields = [
    { key: 'advisor', label: 'Advisor', all: 'All advisors', options: [{ value: 'me', text: user?.fullName ? `My students (${user.fullName})` : 'My students' }, ...filterOptions.advisors.filter(advisor => advisor.email?.toLowerCase() !== user?.email?.toLowerCase()).map((advisor) => ({ value: advisor.email, text: advisor.fullName || advisor.email }))] },
    { key: 'major', label: 'Major', all: 'All majors', options: plain(filterOptions.majors) },
    { key: 'advisingReason', label: 'Advising reason', all: 'All reasons', options: plain(filterOptions.advisingReasons) },
    { key: 'scheduleStatus', label: 'Schedule status', all: 'All statuses', options: plain(filterOptions.scheduleStatuses) },
    { key: 'pendingRequestType', label: 'Pending request', all: 'Any request', options: plain(filterOptions.pendingRequestTypes) },
  ].map((field) => ({ ...field, value: filters[field.key] }))
  const filtered = search !== '' || fields.some((field) => field.value !== '')
  const pageStudents = students.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="page advisor-portal">
      <PageHeader title="Advising students" description="View all advising students, including other advisors’ students." />


      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by name, email or student ID"
        fields={fields}
        onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
        onClear={() => { setSearch(''); setFilters(emptyFilters) }}
      />

      {loading && students.length === 0 ? <Loading label="Loading students…" />
        : error ? <ErrorNotice error={error} title="Advising students could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : students.length === 0 ? (
          <EmptyState title={filtered ? 'No students match' : 'No advising students yet'}>
            {filtered ? 'Try a different search, or remove a filter.' : 'Students appear here once they are marked as advising students.'}
          </EmptyState>
        ) : (
          <DataTable layout="list" paginate={false}>
            <thead><tr><th scope="col">Student</th><th scope="col">Major</th><th scope="col">Advisor</th><th scope="col">Schedule status</th><th scope="col">Waiting on</th><th scope="col">Updated</th></tr></thead>
            <tbody>{pageStudents.map((student) => (
              <tr
                key={student._id || student.studentId}
                className="is-clickable"
                tabIndex={0}
                aria-label={`Open ${student.fullName}`}
                onClick={() => navigate(`/advisor/students/${encodeURIComponent(student.studentId)}`, { state: location.state })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    navigate(`/advisor/students/${encodeURIComponent(student.studentId)}`, { state: location.state })
                  }
                }}
              >
                <td><span className="cell-title">{student.fullName}</span><span className="cell-sub">{student.studentId} · {student.email}</span></td>
                <td>{student.major || '—'}</td>
                <td>{student.assignedAdvisor?.fullName
                  ? <><span className="cell-title">{student.assignedAdvisor.fullName}</span><span className="cell-sub">{student.assignedAdvisor.email}</span></>
                  : <span className="muted">Not assigned</span>}</td>
                <td><Badge plain>{student.workflowStatus || 'No schedule yet'}</Badge></td>
                <td>{student.blockingStep || <span className="muted">Nothing</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatUpdatedAt(student.workflowUpdatedAt)}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}

      {!loading && !error && students.length > 0 && <Pagination page={page} pageSize={pageSize} pageSizes={[5, 10, 20]} totalItems={students.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} noun="students" />}
    </div>
  )
}

export default AdvisingStudents
