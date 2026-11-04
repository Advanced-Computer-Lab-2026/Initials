import AdvisingInfoCard from '../features/student-details/AdvisingInfoCard'
import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../api/axios'
import { demoStudents } from '../demoData'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'
import Icon from '../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import StudentScheduleCard from '../features/student-details/StudentScheduleCard'
import AdvisingStudentRecords from '../features/student-details/AdvisingStudentRecords'

const emptyFilters = { advisor: '', major: '', advisingReason: '', scheduleStatus: '', pendingRequestType: '' }
const emptyOptions = { advisors: [], majors: [], advisingReasons: [], scheduleStatuses: [], pendingRequestTypes: [] }
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// Sample data for previewing the page without a backend: open it with ?demo=1.
function getDemoFilterOptions() {
  const unique = (values) => [...new Set(values.filter(Boolean))].sort()
  return {
    advisors: [...new Map(demoStudents.filter((student) => student.assignedAdvisor).map((student) => [student.assignedAdvisor.email, student.assignedAdvisor])).values()],
    majors: unique(demoStudents.map((student) => student.major)),
    advisingReasons: unique(demoStudents.map((student) => student.advisingReason)),
    scheduleStatuses: unique(demoStudents.map((student) => student.scheduleStatus)),
    pendingRequestTypes: unique(demoStudents.map((student) => student.pendingRequestType)),
  }
}

function formatUpdatedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date)
}

// One advising student in full: profile, weekly schedule and records.
function StudentView({ studentId, demoMode, onBack }) {
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function loadDetails() {
      setLoading(true); setError(''); setStudent(null)
      try {
        if (demoMode) {
          setStudent(demoStudents.find((item) => item.studentId === studentId) || null)
          return
        }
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
  }, [studentId, demoMode, reload])

  return (
    <div className="page">
      <button type="button" className="back-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={onBack}>
        <Icon name="arrow-left" />Back to advising students
      </button>
      <PageHeader
        title={student?.fullName || 'Student'}
        description={student && [student.studentId, student.major].filter(Boolean).join(' · ')}
        actions={student && <Badge plain>{student.workflowStatus || 'No schedule yet'}</Badge>}
      />

      {loading ? <Loading label="Loading student…" />
        : error ? <ErrorNotice error={error} title="This student could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !student ? <EmptyState title="Student not found">This student is no longer in the advising list.</EmptyState>
        : (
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
            {/* Advising schedules are not built yet, so this shows the same hardcoded sample the student sees. */}
            {student._id && <StudentScheduleCard studentId={student._id} sampleFor={student} />}
            {!demoMode && student._id && <AdvisingInfoCard studentId={student._id} />}
            {student._id && <AdvisingStudentRecords studentId={student._id} />}
          </div>
        )}
    </div>
  )
}

function AdvisingStudents() {
  const demoMode = new URLSearchParams(window.location.search).get('demo') === '1'
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [filterOptions, setFilterOptions] = useState(() => demoMode ? getDemoFilterOptions() : emptyOptions)
  const [selectedId, setSelectedId] = useState('')

  // The server does the searching and filtering; the page reloads the list whenever either changes.
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (search.trim()) params.set('studentSearchQuery', search.trim())
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()) })

    async function loadStudents() {
      setLoading(true); setError('')
      try {
        if (demoMode) {
          const query = search.trim().toLowerCase()
          const includes = (value, wanted) => !wanted.trim() || value.toLowerCase().includes(wanted.trim().toLowerCase())
          const advisor = filters.advisor.trim().toLowerCase()
          setFilterOptions(getDemoFilterOptions())
          setStudents(demoStudents.filter((student) =>
            (!query || [student.studentId, student.fullName, student.email].some((value) => value.toLowerCase().includes(query)))
            && (!advisor || (advisor === 'me' ? student.assignedAdvisor?.email === 'mohamed.sayed@guc.edu.eg' : student.assignedAdvisor?.email.toLowerCase().includes(advisor)))
            && includes(student.major, filters.major)
            && includes(student.advisingReason, filters.advisingReason)
            && includes(student.scheduleStatus, filters.scheduleStatus)
            && includes(student.pendingRequestType, filters.pendingRequestType)))
          return
        }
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
  }, [search, filters, demoMode, reload])

  // The search and filters live in this component's state, so they are still set on the way back.
  if (selectedId) return <StudentView studentId={selectedId} demoMode={demoMode} onBack={() => setSelectedId('')} />

  const plain = (values) => values.map((value) => ({ value, text: value }))
  const fields = [
    { key: 'advisor', label: 'Advisor', all: 'All advisors', options: [{ value: 'me', text: 'My students' }, ...filterOptions.advisors.map((advisor) => ({ value: advisor.email, text: advisor.fullName || advisor.email }))] },
    { key: 'major', label: 'Major', all: 'All majors', options: plain(filterOptions.majors) },
    { key: 'advisingReason', label: 'Advising reason', all: 'All reasons', options: plain(filterOptions.advisingReasons) },
    { key: 'scheduleStatus', label: 'Schedule status', all: 'All statuses', options: plain(filterOptions.scheduleStatuses) },
    { key: 'pendingRequestType', label: 'Pending request', all: 'Any request', options: plain(filterOptions.pendingRequestTypes) },
  ].map((field) => ({ ...field, value: filters[field.key] }))
  const filtered = search !== '' || fields.some((field) => field.value !== '')

  return (
    <div className="page">
      <PageHeader title="Advising students" description="Every advising student, including those assigned to other advisors. Select a student to see their profile, schedule and records." />

      {demoMode && <div style={{ marginBottom: 16 }}><Notice title="Sample data">You’re previewing this page with made-up students. Remove ?demo=1 from the address to see real ones.</Notice></div>}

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
          <DataTable>
            <thead><tr><th scope="col">Student</th><th scope="col">Major</th><th scope="col">Advisor</th><th scope="col">Schedule status</th><th scope="col">Waiting on</th><th scope="col">Updated</th></tr></thead>
            <tbody>{students.map((student) => (
              <tr
                key={student._id || student.studentId}
                className="is-clickable"
                tabIndex={0}
                aria-label={`Open ${student.fullName}`}
                onClick={() => setSelectedId(student.studentId)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelectedId(student.studentId)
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

      {!loading && !error && <p className="count-note" role="status">{students.length} {students.length === 1 ? 'student' : 'students'}</p>}
    </div>
  )
}

export default AdvisingStudents
