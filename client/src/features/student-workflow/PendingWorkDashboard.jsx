import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchPendingWork } from './studentWorkflowApi.js'
import { PendingRequestsTable, PendingStudentsTable } from './PendingWorkTables.jsx'
import FilterBar from '../../components/FilterBar'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'

const ALL = 'All'

// Each way of grouping the dashboard. `rows` says what a group holds: students, or requests of that type.
const GROUPINGS = [
  { key: 'studentType', label: 'Student type', rows: 'students' },
  { key: 'requestType', label: 'Request type', rows: 'requests' },
  { key: 'advisor', label: 'Advisor', rows: 'students' },
]

// `key` is also the URL parameter name, so the view survives opening a student and going back.
// A request carries the same student fields on `request.student` that a student row carries directly.
const FILTERS = [
  { key: 'type', label: 'Student type', all: 'All types', value: (s) => s.studentType },
  { key: 'advisor', label: 'Advisor', all: 'All advisors', value: (s) => s.advisor?.name ?? 'No advisor' },
  { key: 'status', label: 'Schedule status', all: 'All statuses', value: (s) => s.workflowStatus ?? 'No schedule yet' },
  { key: 'blocking', label: 'Waiting on', all: 'Any step', value: (s) => s.blockingStep ?? 'None' },
]

function matchesSearch(student, term) {
  return !term || [student.fullName, student.studentId].some((value) => value.toLowerCase().includes(term))
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

function PendingWorkDashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const grouping = GROUPINGS.find((g) => g.key === params.get('group')) ?? GROUPINGS[0]
  const filters = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, params.get(f.key) ?? ALL])), [params])

  useEffect(() => {
    let cancelled = false
    fetchPendingWork()
      .then((result) => { if (!cancelled) { setData(result); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reload])

  const { sections, fields, allStudents } = useMemo(() => {
    if (!data) return { sections: [], fields: [], allStudents: [] }
    const term = search.trim().toLowerCase()
    const keep = (student) => matchesSearch(student, term) && FILTERS.every((f) => filters[f.key] === ALL || f.value(student) === filters[f.key])

    const sections = data.groups[grouping.key].map((group) => ({
      key: group.key,
      blockedCount: group.blockedCount,
      students: group.students?.filter(keep),
      requests: group.requests?.filter((request) => keep(request.student)),
    }))

    // Filter options come from every student, never from the currently visible ones.
    const allStudents = data.groups.studentType.flatMap((group) => group.students)
    const fields = FILTERS.map((f) => {
      const values = new Set(allStudents.map(f.value).filter(Boolean))
      if (filters[f.key] !== ALL) values.add(filters[f.key])
      return { key: f.key, label: f.label, all: f.all, value: filters[f.key], options: [...values].sort().map((value) => ({ value, text: value })) }
    })
    return { sections, fields, allStudents }
  }, [data, grouping, search, filters])

  function setParam(key, value, emptyValue) {
    setParams((previous) => { const next = new URLSearchParams(previous); if (value === emptyValue) next.delete(key); else next.set(key, value); return next }, { replace: true })
  }

  const clearAll = () => setParams(grouping === GROUPINGS[0] ? {} : { group: grouping.key }, { replace: true })
  const shown = sections.reduce((total, section) => total + (section.students ?? section.requests).length, 0)
  const noRequestsAnywhere = data?.summary.requestCount === 0

  return (
    <div className="page">
      <PageHeader title="Pending work" description="Where every student stands, what is holding them up, and which requests are waiting for a decision." />

      {loading ? <Loading label="Loading pending work…" />
        : error ? <ErrorNotice error={error} title="Pending work could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : (
          <div className="stack">
            <dl className="stat-row">
              <div><dt>Students</dt><dd>{data.summary.studentCount}</dd></div>
              <div><dt>Held up at a step</dt><dd>{data.summary.blockedCount}</dd></div>
              <div><dt>Requests awaiting action</dt><dd>{data.summary.requestCount}</dd></div>
            </dl>

            {data.unavailableRequestTypes.length > 0 && (
              <Notice tone="error" title="Some requests could not be loaded">
                {data.unavailableRequestTypes.join(', ')} {data.unavailableRequestTypes.length === 1 ? 'is' : 'are'} missing from the counts below. Try again in a moment.
              </Notice>
            )}

            <div>
              <div className="segmented" role="group" aria-label="Group by">
                {GROUPINGS.map((g) => (
                  <button key={g.key} type="button" aria-pressed={g.key === grouping.key} onClick={() => setParam('group', g.key, GROUPINGS[0].key)}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <FilterBar
              search={search}
              onSearch={(value) => setParam('q', value, '')}
              placeholder="Search by name or student ID"
              fields={fields}
              emptyValue={ALL}
              onChange={(key, value) => setParam(key, value, ALL)}
              onClear={clearAll}
            />

            {allStudents.length === 0
              ? <EmptyState title="No students yet">Students appear here once their accounts exist.</EmptyState>
              : sections.map((section) => {
                const rows = section.students ?? section.requests
                const heading = grouping.rows === 'students'
                  ? `${plural(rows.length, 'student')} · ${section.blockedCount} held up`
                  : plural(rows.length, 'request')
                const nothingWaiting = grouping.rows === 'requests' && noRequestsAnywhere
                return (
                  <section key={section.key} aria-labelledby={`group-${section.key}`}>
                    <h2 className="section-title" id={`group-${section.key}`}>{section.key}</h2>
                    <p className="section-note">{heading}</p>
                    {rows.length === 0 ? (
                      <EmptyState title={nothingWaiting ? 'Nothing waiting' : 'No matches'}>
                        {nothingWaiting ? 'No requests of this type are waiting for action.' : 'Try a different search, or remove a filter.'}
                      </EmptyState>
                    ) : grouping.rows === 'students' ? <PendingStudentsTable students={section.students} /> : <PendingRequestsTable requests={section.requests} />}
                  </section>
                )
              })}

            <p className="count-note" role="status">Showing {plural(shown, grouping.rows === 'students' ? 'student' : 'request')}</p>
          </div>
        )}
    </div>
  )
}

export default PendingWorkDashboard
