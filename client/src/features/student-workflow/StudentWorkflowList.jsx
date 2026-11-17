import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchStudentWorkflowStatuses, fetchStudentFilterOptions } from './studentWorkflowApi.js'
import StudentTable from './StudentTable.jsx'
import FilterBar from '../../components/FilterBar'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'

const ALL = 'All'

const FILTERS = [
  { key: 'type', label: 'Student type', all: 'All types', value: (s) => s.studentType },
  { key: 'advisor', label: 'Advisor', all: 'All advisors', value: (s) => s.advisor?.name ?? 'No advisor' },
  { key: 'major', label: 'Major', all: 'All majors', value: (s) => s.major },
  { key: 'semester', label: 'Semester', all: 'All semesters', value: (s) => String(s.currentSemester), numeric: true },
  { key: 'standing', label: 'Academic standing', all: 'All standings', value: (s) => s.academicStanding ?? 'Not set' },
  { key: 'status', label: 'Schedule status', all: 'All statuses', value: (s) => s.workflowStatus ?? 'No schedule yet' },
  { key: 'blocking', label: 'Waiting on', all: 'Any step', value: (s) => s.blockingStep ?? 'None' },
  { key: 'account', label: 'Account', all: 'Any account status', value: (s) => s.accountStatus ?? 'Not set' },
]

function matchesSearch(student, term) {
  if (!term) return true
  return [student.fullName, student.gucEmail, student.studentId].some((value) => value.toLowerCase().includes(term))
}

function StudentWorkflowList() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [availableFilters, setAvailableFilters] = useState({})
  const [page, setPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const filters = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, params.get(f.key) ?? ALL])), [params])

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchStudentWorkflowStatuses(), fetchStudentFilterOptions()])
      .then(([rows, options]) => { if (!cancelled) { setStudents(rows); setAvailableFilters(options); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reload])

  const { visible, fields } = useMemo(() => {
    const term = search.trim().toLowerCase()
    const visible = students.filter((s) => matchesSearch(s, term) && FILTERS.every((f) => filters[f.key] === ALL || f.value(s) === filters[f.key]))

    const fields = FILTERS.map((f) => {
      const values = new Set([...(availableFilters[f.key] || []), ...students.map(f.value)].filter(Boolean))
      if (filters[f.key] !== ALL) values.add(filters[f.key])
      const sorted = [...values].sort(f.numeric ? (a, b) => a - b : undefined)
      return { key: f.key, label: f.label, all: f.all, value: filters[f.key], options: sorted.map((value) => ({ value, text: value })) }
    })

    return { visible, fields }
  }, [students, search, filters, availableFilters])

  useEffect(() => { setPage(1) }, [search, params.toString()])
  const pageSize = 10
  const pageStudents = visible.slice((page - 1) * pageSize, page * pageSize)

  function setSearch(value) {
    setParams((previous) => { const next = new URLSearchParams(previous); if (value) next.set('q', value); else next.delete('q'); return next }, { replace: true })
  }

  function setFilter(key, value) {
    setParams((previous) => { const next = new URLSearchParams(previous); if (value === ALL) next.delete(key); else next.set(key, value); return next }, { replace: true })
  }

  return (
    <div className="page">
      <PageHeader title="Students" description="Select a student to view scheduling progress." />

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by name, email or student ID"
        fields={fields}
        emptyValue={ALL}
        onChange={setFilter}
        onClear={() => setParams({}, { replace: true })}
      />

      {loading ? <Loading label="Loading students…" />
        : error ? <ErrorNotice error={error} title="Students could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : visible.length === 0 ? (
          <EmptyState title={students.length === 0 ? 'No students yet' : 'No students match'}>
            {students.length === 0 ? 'Students appear here once their accounts exist.' : 'Try a different search, or remove a filter.'}
          </EmptyState>
        ) : <><StudentTable students={pageStudents} /><Pagination page={page} pageSize={pageSize} totalItems={visible.length} onPageChange={setPage} noun="students" /></>}

      {!loading && !error && visible.length <= pageSize && <p className="count-note" role="status">Showing {visible.length} of {students.length} students</p>}
    </div>
  )
}

export default StudentWorkflowList
