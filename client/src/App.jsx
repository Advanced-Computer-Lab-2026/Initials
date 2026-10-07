import { useEffect, useState } from 'react'
import './App.css'

const emptyFilters = { advisor: '', major: '', advisingReason: '', scheduleStatus: '', pendingRequestType: '' }

function formatUpdatedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function App() {
  const [advisingStudents, setAdvisingStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [studentSearchQuery, setStudentSearchQuery] = useState('')
  const [studentFilters, setStudentFilters] = useState(emptyFilters)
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
        const suffix = params.size ? `?${params.toString()}` : ''
        const response = await fetch(`/api/advisor/students${suffix}`, { signal: controller.signal })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Could not load advising students.')
        setAdvisingStudents(data.students || [])
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    loadStudents()
    return () => controller.abort()
  }, [studentSearchQuery, studentFilters])

  useEffect(() => {
    if (!selectedAdvisingStudentId) return undefined
    const controller = new AbortController()
    async function loadDetails() {
      setDetailLoading(true)
      setDetailError('')
      setSelectedAdvisingStudent(null)
      try {
        const response = await fetch(`/api/advisor/students/${encodeURIComponent(selectedAdvisingStudentId)}`, { signal: controller.signal })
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
  }, [selectedAdvisingStudentId])

  const setFilter = (key, value) => setStudentFilters((current) => ({ ...current, [key]: value }))

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="GUC Advising home"><span className="brand-mark">G</span><span>GUC <b>Advising</b></span></a>
        <div className="topbar-context"><span className="role-dot" /> Advisor workspace</div>
      </header>
      <section className="content">
        <div className="eyebrow">STUDENT MANAGEMENT</div>
        <div className="page-heading">
          <div><h1>Advising students</h1><p className="subtitle">Search, filter, and review advising progress.</p></div>
          {!loading && !error && <div className="student-count"><strong>{advisingStudents.length}</strong> {advisingStudents.length === 1 ? 'student' : 'students'}</div>}
        </div>
        <section className="list-card" aria-label="Advising students">
          <div className="student-tools">
            <label className="search-control">Search students<input value={studentSearchQuery} onChange={(event) => setStudentSearchQuery(event.target.value)} placeholder="Student ID, name, or GUC email" /></label>
            <label>Advisor email<input value={studentFilters.advisor} onChange={(event) => setFilter('advisor', event.target.value)} placeholder="Any advisor" /></label>
            <label>Major<input value={studentFilters.major} onChange={(event) => setFilter('major', event.target.value)} placeholder="Any major" /></label>
            <label>Advising reason<input value={studentFilters.advisingReason} onChange={(event) => setFilter('advisingReason', event.target.value)} placeholder="Any reason" /></label>
            <label>Schedule status<input value={studentFilters.scheduleStatus} onChange={(event) => setFilter('scheduleStatus', event.target.value)} placeholder="Any status" /></label>
            <label>Pending request type<input value={studentFilters.pendingRequestType} onChange={(event) => setFilter('pendingRequestType', event.target.value)} placeholder="Any request" /></label>
            <div className="filter-actions"><button className="clear-filters" type="button" onClick={() => setFilter('advisor', 'me')}>My assigned students</button><button className="clear-filters" type="button" onClick={() => { setStudentSearchQuery(''); setStudentFilters(emptyFilters) }}>Clear filters</button></div>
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

export default App
