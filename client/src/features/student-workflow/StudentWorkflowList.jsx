import { useEffect, useMemo, useState } from 'react'
import { fetchStudentWorkflowStatuses } from './studentWorkflowApi.js'
import StudentTable from './StudentTable.jsx'
import './studentWorkflow.css'

const ALL = 'All'

// `key` is also the URL parameter name, so filtered results survive opening a student and going back.
const FILTERS = [
  { key: 'type', label: 'Student type', all: 'All types', value: (s) => s.studentType },
  { key: 'advisor', label: 'Assigned Advisor', all: 'All advisors', value: (s) => s.advisor?.name ?? 'No advisor' },
  { key: 'major', label: 'Major', all: 'All majors', value: (s) => s.major },
  { key: 'semester', label: 'Current semester', all: 'All semesters', value: (s) => String(s.currentSemester), numeric: true },
  { key: 'standing', label: 'Academic standing', all: 'All standings', value: (s) => s.academicStanding ?? 'Not set' },
  { key: 'status', label: 'Workflow status', all: 'All statuses', value: (s) => s.workflowStatus ?? 'No schedule yet' },
  { key: 'blocking', label: 'Blocking step', all: 'All blocking steps', value: (s) => s.blockingStep ?? 'None' },
  { key: 'account', label: 'Account status', all: 'All account statuses', value: (s) => s.accountStatus ?? 'Not set' },
]

const NO_FILTERS = Object.fromEntries(FILTERS.map((f) => [f.key, ALL]))

function readUrlState() {
  const params = new URLSearchParams(window.location.search)
  return {
    search: params.get('q') ?? '',
    filters: Object.fromEntries(FILTERS.map((f) => [f.key, params.get(f.key) ?? ALL])),
  }
}

function matchesSearch(student, term) {
  if (!term) return true
  return [student.fullName, student.gucEmail, student.studentId].some((v) => v.toLowerCase().includes(term))
}

function StudentWorkflowList() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState(() => readUrlState().search)
  const [filters, setFilters] = useState(() => readUrlState().filters)

  useEffect(() => {
    fetchStudentWorkflowStatuses()
      .then(setStudents)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const params = new URLSearchParams()
    if (search) params.set('q', search)
    for (const f of FILTERS) {
      if (filters[f.key] !== ALL) params.set(f.key, filters[f.key])
    }
    const query = params.toString()
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname)
  }, [search, filters])

  // Each dropdown only offers values that still have students under the other filters.
  const { visible, options } = useMemo(() => {
    const searched = students.filter((s) => matchesSearch(s, search.trim().toLowerCase()))
    const passes = (s, skipKey) =>
      FILTERS.every((f) => f.key === skipKey || filters[f.key] === ALL || f.value(s) === filters[f.key])

    const options = {}
    for (const f of FILTERS) {
      const values = new Set(searched.filter((s) => passes(s, f.key)).map(f.value))
      if (filters[f.key] !== ALL) values.add(filters[f.key])
      options[f.key] = [...values].sort(f.numeric ? (a, b) => a - b : undefined)
    }

    return { visible: searched.filter((s) => passes(s)), options }
  }, [students, search, filters])

  const hasActiveFilters = search !== '' || FILTERS.some((f) => filters[f.key] !== ALL)

  function setFilter(key, value) {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  function clearFilters() {
    setSearch('')
    setFilters(NO_FILTERS)
  }

  return (
    <main className="sw-page">
      <header className="sw-header">
        <h1>Student Scheduling Workflow</h1>
        <p>All GUC students and where each one is in the scheduling workflow. Select a student to open their details.</p>
      </header>

      <div className="sw-filters">
        <input
          type="search"
          placeholder="Search name, email or ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search students"
        />
        <button type="button" className="sw-button-secondary" onClick={clearFilters} disabled={!hasActiveFilters}>
          Clear filters
        </button>
      </div>

      <div className="sw-filter-grid">
        {FILTERS.map((f) => (
          <label key={f.key}>
            <span>{f.label}</span>
            <select value={filters[f.key]} onChange={(e) => setFilter(f.key, e.target.value)}>
              <option value={ALL}>{f.all}</option>
              {options[f.key].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {loading && <p className="sw-message">Loading students…</p>}
      {error && <p className="sw-message sw-error">Could not load students: {error}</p>}

      {!loading && !error && (
        <>
          <p className="sw-count">
            Showing {visible.length} of {students.length} students
          </p>
          <StudentTable students={visible} emptyMessage="No students match these filters." />
        </>
      )}
    </main>
  )
}

export default StudentWorkflowList
