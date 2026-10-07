import { useEffect, useState } from 'react'
import { API_BASE_URL, authHeader } from '../api/axios'
import { demoStudents } from '../demoData'
import './AdvisingStudents.css'

const emptyFilters = { advisor: '', major: '', advisingReason: '', scheduleStatus: '', pendingRequestType: '' }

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
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function AdvisingStudents() {
  const demoMode = new URLSearchParams(window.location.search).get('demo') === '1'
  const [advisingStudents, setAdvisingStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [studentSearchQuery, setStudentSearchQuery] = useState('')
  const [studentFilters, setStudentFilters] = useState(emptyFilters)
  const [filterOptions, setFilterOptions] = useState(() => demoMode ? getDemoFilterOptions() : { advisors: [], majors: [], advisingReasons: [], scheduleStatuses: [], pendingRequestTypes: [] })
  const [selectedAdvisingStudentId, setSelectedAdvisingStudentId] = useState('')
  const [selectedAdvisingStudent, setSelectedAdvisingStudent] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (studentSearchQuery.trim()) params.set('studentSearchQuery', studentSearchQuery.trim())
    Object.entries(studentFilters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()) })
    async function loadStudents() {
      setLoading(true)
      setError('')
      try {
        if (demoMode) {
          setFilterOptions(getDemoFilterOptions())
          const matches = demoStudents.filter((student) => {
            const query = studentSearchQuery.trim().toLowerCase()
            const advisor = studentFilters.advisor.trim().toLowerCase()
            return (!query || [student.studentId, student.fullName, student.email].some((value) => value.toLowerCase().includes(query)))
              && (!advisor || (advisor === 'me' ? student.assignedAdvisor?.email === 'mohamed.sayed@guc.edu.eg' : student.assignedAdvisor?.email.toLowerCase().includes(advisor)))
              && (!studentFilters.major.trim() || student.major.toLowerCase().includes(studentFilters.major.trim().toLowerCase()))
              && (!studentFilters.advisingReason.trim() || student.advisingReason.toLowerCase().includes(studentFilters.advisingReason.trim().toLowerCase()))
              && (!studentFilters.scheduleStatus.trim() || student.scheduleStatus.toLowerCase().includes(studentFilters.scheduleStatus.trim().toLowerCase()))
              && (!studentFilters.pendingRequestType.trim() || student.pendingRequestType.toLowerCase().includes(studentFilters.pendingRequestType.trim().toLowerCase()))
          })
          setAdvisingStudents(matches)
          return
        }
        const suffix = params.size ? `?${params.toString()}` : ''
        const response = await fetch(`${API_BASE_URL}/advisor/students${suffix}`, { headers: authHeader(), signal: controller.signal })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Could not load advising students.')
        setAdvisingStudents(data.students || [])
        setFilterOptions(data.filterOptions || { advisors: [], majors: [], advisingReasons: [], scheduleStatuses: [], pendingRequestTypes: [] })
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadStudents()
    return () => controller.abort()
  }, [studentSearchQuery, studentFilters, demoMode])

  useEffect(() => {
    if (!selectedAdvisingStudentId) return undefined
    const controller = new AbortController()
    async function loadDetails() {
      setDetailLoading(true)
      setDetailError('')
      setSelectedAdvisingStudent(null)
      try {
        if (demoMode) {
          setSelectedAdvisingStudent(demoStudents.find((student) => student.studentId === selectedAdvisingStudentId) || null)
          return
        }
        const response = await fetch(`${API_BASE_URL}/advisor/students/${encodeURIComponent(selectedAdvisingStudentId)}`, { headers: authHeader(), signal: controller.signal })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Could not load student details.')
        setSelectedAdvisingStudent(data.student)
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setDetailError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setDetailLoading(false)
      }
    }
    loadDetails()
    return () => controller.abort()
  }, [selectedAdvisingStudentId, demoMode])

  const setFilter = (key, value) => setStudentFilters((current) => ({ ...current, [key]: value }))

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="GUC Advising home"><span className="brand-mark">G</span><span>GUC <b>Advising</b></span></a>
        <div className="topbar-context"><span className="role-dot" /> Advisor workspace</div>
      </header>
      <section className="content">
        <div className="eyebrow">{demoMode ? 'DEMO DATA · LOCAL PREVIEW' : 'STUDENT MANAGEMENT'}</div>
        <div className="page-heading">
          <div><h1>Advising students</h1><p className="subtitle">Search, filter, and review advising progress.</p></div>
          {!loading && !error && <div className="student-count"><strong>{advisingStudents.length}</strong> {advisingStudents.length === 1 ? 'student' : 'students'}</div>}
        </div>
        <section className="list-card" aria-label="Advising students">
          <div className="student-tools">
            <label className="search-control">Search students<input value={studentSearchQuery} onChange={(event) => setStudentSearchQuery(event.target.value)} placeholder="Student ID, name, or GUC email" /></label>
            <label className="filter-advisor">Advisor<select value={studentFilters.advisor} onChange={(event) => setFilter('advisor', event.target.value)}><option value="">Any advisor</option><option value="me">My assigned students</option>{filterOptions.advisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.fullName ? `${advisor.fullName} · ` : ''}{advisor.email}</option>)}</select></label>
            <label className="filter-major">Major<select value={studentFilters.major} onChange={(event) => setFilter('major', event.target.value)}><option value="">Any major</option>{filterOptions.majors.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label className="filter-reason">Advising reason<select value={studentFilters.advisingReason} onChange={(event) => setFilter('advisingReason', event.target.value)}><option value="">Any reason</option>{filterOptions.advisingReasons.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label className="filter-status">Schedule status<select value={studentFilters.scheduleStatus} onChange={(event) => setFilter('scheduleStatus', event.target.value)}><option value="">Any status</option>{filterOptions.scheduleStatuses.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label className="filter-request">Pending request type<select value={studentFilters.pendingRequestType} onChange={(event) => setFilter('pendingRequestType', event.target.value)}><option value="">Any request</option>{filterOptions.pendingRequestTypes.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <div className="filter-actions"><button className="clear-filters" type="button" onClick={() => { setStudentSearchQuery(''); setStudentFilters(emptyFilters) }}>Clear filters</button></div>
          </div>
          {loading ? <div className="message-state" role="status"><span className="spinner" /> Loading students…</div>
            : error ? <div className="message-state error-state" role="alert"><strong>Student list unavailable</strong><span>{error}</span></div>
              : advisingStudents.length === 0 ? <div className="message-state empty-state"><div className="empty-icon" aria-hidden="true">◎</div><strong>No matching advising students</strong><span>Try changing or clearing your search and filters.</span></div>
                : <div className="table-scroll"><table><thead><tr><th>Student</th><th>Major</th><th>Assigned advisor</th><th>Workflow status</th><th>Blocking step</th><th>Last updated</th><th>Details</th></tr></thead>
                  <tbody>{advisingStudents.map((advisingStudent) => <tr key={advisingStudent._id || advisingStudent.studentId}>
                    <td><div className="student-name">{advisingStudent.fullName}</div><div className="student-meta"><span>{advisingStudent.studentId}</span><span>{advisingStudent.email}</span></div></td>
                    <td>{advisingStudent.major || '—'}</td>
                    <td>{advisingStudent.assignedAdvisor?.fullName ? <><div className="advisor-name">{advisingStudent.assignedAdvisor.fullName}</div><div className="muted-text">{advisingStudent.assignedAdvisor.email}</div></> : <span className="muted-text">Unassigned</span>}</td>
                    <td><span className="status-pill">{advisingStudent.workflowStatus}</span></td><td>{advisingStudent.blockingStep || <span className="muted-text">None</span>}</td>
                    <td className="date-cell">{formatUpdatedAt(advisingStudent.workflowUpdatedAt)}</td>
                    <td><button className="details-button" type="button" onClick={() => setSelectedAdvisingStudentId(advisingStudent.studentId)}>View details</button></td>
                  </tr>)}</tbody></table></div>}
        </section>
        <p className="list-note">Advisors can view all advising students, including those assigned to other advisors.</p>
      </section>
      {selectedAdvisingStudentId && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAdvisingStudentId('') }}>
        <section className="details-panel" role="dialog" aria-modal="true" aria-labelledby="details-title">
          <div className="details-heading"><div><div className="eyebrow">STUDENT DETAILS</div><h2 id="details-title">{selectedAdvisingStudent?.fullName || selectedAdvisingStudentId}</h2></div><button className="close-button" type="button" onClick={() => setSelectedAdvisingStudentId('')} aria-label="Close details">×</button></div>
          {detailLoading ? <div className="message-state"><span className="spinner" /> Loading details…</div> : detailError ? <div className="message-state error-state" role="alert">{detailError}</div> : selectedAdvisingStudent && <dl className="details-grid">
            <dt>Student ID</dt><dd>{selectedAdvisingStudent.studentId || '—'}</dd><dt>Email</dt><dd>{selectedAdvisingStudent.email || '—'}</dd><dt>Major</dt><dd>{selectedAdvisingStudent.major || '—'}</dd>
            <dt>Assigned advisor</dt><dd>{selectedAdvisingStudent.assignedAdvisor?.fullName || 'Unassigned'}{selectedAdvisingStudent.assignedAdvisor?.email ? ` · ${selectedAdvisingStudent.assignedAdvisor.email}` : ''}</dd>
            <dt>Workflow status</dt><dd>{selectedAdvisingStudent.workflowStatus || '—'}</dd><dt>Blocking step</dt><dd>{selectedAdvisingStudent.blockingStep || 'None'}</dd><dt>Last updated</dt><dd>{formatUpdatedAt(selectedAdvisingStudent.workflowUpdatedAt)}</dd>
            <dt>Advising reason</dt><dd>{selectedAdvisingStudent.advisingReason || '—'}</dd><dt>Schedule status</dt><dd>{selectedAdvisingStudent.scheduleStatus || '—'}</dd><dt>Pending request</dt><dd>{selectedAdvisingStudent.pendingRequestType || '—'}</dd>
          </dl>}
        </section>
      </div>}
    </main>
  )
}

export default AdvisingStudents
