import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../api/axios'
import { demoStudents } from '../demoData'
import PortalIcon from '../components/PortalIcon'
import StudentScheduleCard from '../features/student-details/StudentScheduleCard'
import '../features/student-workflow/studentWorkflow.css'
import '../features/student-details/studentDetails.css'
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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterDialog = useRef(null)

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

  useEffect(() => {
    if (filtersOpen) filterDialog.current?.showModal()
    else filterDialog.current?.close()
  }, [filtersOpen])

  const setFilter = (key, value) => setStudentFilters((current) => ({ ...current, [key]: value }))
  const clearFilters = () => { setStudentSearchQuery(''); setStudentFilters(emptyFilters) }
  const plain = (values) => values.map((value) => ({ value, text: value }))
  const filterFields = [
    { key: 'advisor', label: 'Assigned advisor', all: 'All advisors', options: [{ value: 'me', text: 'My assigned students' }, ...filterOptions.advisors.map((advisor) => ({ value: advisor.email, text: advisor.fullName || advisor.email }))] },
    { key: 'major', label: 'Major', all: 'All majors', options: plain(filterOptions.majors) },
    { key: 'advisingReason', label: 'Advising reason', all: 'All reasons', options: plain(filterOptions.advisingReasons) },
    { key: 'scheduleStatus', label: 'Schedule status', all: 'All statuses', options: plain(filterOptions.scheduleStatuses) },
    { key: 'pendingRequestType', label: 'Pending request type', all: 'All requests', options: plain(filterOptions.pendingRequestTypes) },
  ]
  const activeFilters = filterFields.filter((field) => studentFilters[field.key] !== '')
  const hasActiveFilters = studentSearchQuery !== '' || activeFilters.length > 0

  return (
    // Rendered inside the portal layout, which provides the sidebar, top bar and log out.
    <div className="app-shell">
      <section className="content">
        <div className="eyebrow">{demoMode ? 'DEMO DATA · LOCAL PREVIEW' : 'STUDENT MANAGEMENT'}</div>
        <div className="page-heading">
          <div><h1>Advising students</h1><p className="subtitle">Search, filter, and review advising progress.</p></div>
          {!loading && !error && <div className="student-count"><strong>{advisingStudents.length}</strong> {advisingStudents.length === 1 ? 'student' : 'students'}</div>}
        </div>
        {/* Same filtering as the administrator's student list: search, a Filtering dialog, and chips. */}
        <div className="sw-filters">
          <input type="search" aria-label="Search students" value={studentSearchQuery} onChange={(event) => setStudentSearchQuery(event.target.value)} placeholder="Search name, email or ID" />
          <button type="button" className="sw-button-secondary sw-filter-toggle" aria-expanded={filtersOpen} aria-controls="advising-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}><PortalIcon name="filter" />Filtering{activeFilters.length > 0 && <span className="sw-filter-count">{activeFilters.length}</span>}</button>
          <button type="button" className="sw-button-secondary" onClick={clearFilters} disabled={!hasActiveFilters}>Clear filters</button>
        </div>
        <dialog ref={filterDialog} id="advising-filter-panel" className="student-filter-dialog" aria-labelledby="advising-filter-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setFiltersOpen(false) } }} onCancel={() => setFiltersOpen(false)} onClose={() => setFiltersOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) setFiltersOpen(false) }}>
          <div className="student-filter-content">
            <header className="student-filter-header"><div className="student-filter-heading-icon"><PortalIcon name="filter" /></div><div><p>REFINE YOUR VIEW</p><h2 id="advising-filter-title">Filter advising students</h2></div><button type="button" className="student-filter-close" aria-label="Close filters" onClick={() => setFiltersOpen(false)}>×</button></header>
            <div className="student-filter-body"><p className="student-filter-intro">Choose any combination of filters.</p><div className="sw-filter-grid">
              {filterFields.map((field) => <label key={field.key}><span>{field.label}</span><select value={studentFilters[field.key]} onChange={(event) => setFilter(field.key, event.target.value)}><option value="">{field.all}</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}</select></label>)}
            </div></div>
            <footer className="student-filter-footer"><span role="status">{loading ? 'Loading…' : advisingStudents.length === 0 ? 'No students available' : `${advisingStudents.length} ${advisingStudents.length === 1 ? 'student' : 'students'} found`}</span><div><button type="button" className="portal-button secondary" onClick={clearFilters} disabled={!hasActiveFilters}>Reset filters</button><button type="button" className="portal-button" onClick={() => setFiltersOpen(false)}>Show results <PortalIcon name="arrow" /></button></div></footer>
          </div>
        </dialog>
        {activeFilters.length > 0 && <div className="sw-filter-chips" aria-label="Applied filters">{activeFilters.map((field) => <button key={field.key} onClick={() => setFilter(field.key, '')} aria-label={'Remove ' + field.label + ' filter'}>{field.label}: {field.options.find((option) => option.value === studentFilters[field.key])?.text || studentFilters[field.key]}<span aria-hidden="true">×</span></button>)}</div>}
        <section className="list-card" aria-label="Advising students">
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
          {!detailLoading && !detailError && selectedAdvisingStudent?._id && <StudentScheduleCard studentId={selectedAdvisingStudent._id} />}
        </section>
      </div>}
    </div>
  )
}

export default AdvisingStudents
