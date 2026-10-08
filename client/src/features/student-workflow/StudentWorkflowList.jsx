import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchStudentWorkflowStatuses, fetchStudentFilterOptions } from './studentWorkflowApi.js'
import StudentTable from './StudentTable.jsx'
import PortalIcon from '../../components/PortalIcon'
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

function matchesSearch(student, term) {
  if (!term) return true
  return [student.fullName, student.gucEmail, student.studentId].some((v) => v.toLowerCase().includes(term))
}

function StudentWorkflowList() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [availableFilters, setAvailableFilters] = useState({})
  const filterDialog = useRef(null)
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const filters = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, params.get(f.key) ?? ALL])), [params])
  function setSearch(value) {
    setParams((previous) => { const next = new URLSearchParams(previous); if (value) next.set('q', value); else next.delete('q'); return next }, { replace: true })
  }

  useEffect(() => {
    Promise.all([fetchStudentWorkflowStatuses(), fetchStudentFilterOptions()])
      .then(([rows, options]) => { setStudents(rows); setAvailableFilters(options) })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (filtersOpen) filterDialog.current?.showModal()
    else filterDialog.current?.close()
  }, [filtersOpen])

  // Options come from the full domain, never from the currently filtered results.
  const { visible, options } = useMemo(() => {
    const searched = students.filter((s) => matchesSearch(s, search.trim().toLowerCase()))
    const passes = (s, skipKey) =>
      FILTERS.every((f) => f.key === skipKey || filters[f.key] === ALL || f.value(s) === filters[f.key])

    const options = {}
    for (const f of FILTERS) {
      const values = new Set([...(availableFilters[f.key] || []), ...students.map(f.value)].filter(Boolean))
      if (filters[f.key] !== ALL) values.add(filters[f.key])
      options[f.key] = [...values].sort(f.numeric ? (a, b) => a - b : undefined)
    }

    return { visible: searched.filter((s) => passes(s)), options }
  }, [students, search, filters, availableFilters])

  const activeFilters = FILTERS.filter((filter) => filters[filter.key] !== ALL)
  const hasActiveFilters = search !== '' || FILTERS.some((f) => filters[f.key] !== ALL)

  function setFilter(key, value) {
    setParams((previous) => { const next = new URLSearchParams(previous); if (value === ALL) next.delete(key); else next.set(key, value); return next }, { replace: true })
  }

  function clearFilters() {
    setParams({}, { replace: true })
  }

  return (
    <section className="sw-page">
      <header className="sw-header">
        <p className="portal-eyebrow">STUDENT MANAGEMENT</p>
        <h1>Student profiles</h1>
        <p>Search students, review their profiles and follow their scheduling progress.</p>
      </header>

      <div className="sw-filters">
        <input
          type="search"
          placeholder="Search name, email or ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search students"
        />
        <button type="button" className="sw-button-secondary sw-filter-toggle" aria-expanded={filtersOpen} aria-controls="student-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}><PortalIcon name="filter" />Filtering{activeFilters.length > 0 && <span className="sw-filter-count">{activeFilters.length}</span>}</button>
        <button type="button" className="sw-button-secondary" onClick={clearFilters} disabled={!hasActiveFilters}>
          Clear filters
        </button>
      </div>

      <dialog ref={filterDialog} id="student-filter-panel" className="student-filter-dialog" aria-labelledby="student-filter-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setFiltersOpen(false) } }} onCancel={() => setFiltersOpen(false)} onClose={() => setFiltersOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) setFiltersOpen(false) }}>
        <div className="student-filter-content">
        <header className="student-filter-header"><div className="student-filter-heading-icon"><PortalIcon name="filter" /></div><div><p>REFINE YOUR VIEW</p><h2 id="student-filter-title">Filter student profiles</h2></div><button type="button" className="student-filter-close" aria-label="Close filters" onClick={() => setFiltersOpen(false)}>×</button></header>
        <div className="student-filter-body"><p className="student-filter-intro">Choose any combination. All options stay available, even when there are no matching students.</p><div className="sw-filter-grid">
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
      </div></div><footer className="student-filter-footer"><span role="status">{visible.length === 0 ? 'No students available' : `${visible.length} ${visible.length === 1 ? 'student' : 'students'} found`}</span><div><button type="button" className="portal-button secondary" onClick={clearFilters} disabled={!hasActiveFilters}>Reset filters</button><button type="button" className="portal-button" onClick={() => setFiltersOpen(false)}>Show results <PortalIcon name="arrow" /></button></div></footer>
        </div>
      </dialog>
      {activeFilters.length > 0 && <div className="sw-filter-chips" aria-label="Applied filters">{activeFilters.map((filter) => <button key={filter.key} onClick={() => setFilter(filter.key, ALL)} aria-label={"Remove " + filter.label + " filter"}>{filter.label}: {filters[filter.key]}<span aria-hidden="true">×</span></button>)}</div>}

      {loading && <p className="sw-message">Loading students…</p>}
      {error && <p className="sw-message sw-error">Could not load students: {error}</p>}

      {!loading && !error && (
        <>
          <p className="sw-count">
            Showing {visible.length} of {students.length} students
          </p>
          <StudentTable students={visible} emptyMessage="No students available" />
        </>
      )}
    </section>
  )
}

export default StudentWorkflowList
