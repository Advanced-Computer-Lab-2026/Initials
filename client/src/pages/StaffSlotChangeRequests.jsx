import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getStaffSlotChangeFilterOptions,
  getStaffSlotChangeRequest,
  getStaffSlotChangeRequests,
} from '../api/slotChangeRequests'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'

const EMPTY_OPTIONS = { statuses: [], advisors: [], courses: [] }
const EMPTY_FILTERS = { status: '', advisorId: '', courseId: '', submittedFrom: '', submittedTo: '' }
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateTimeFormat.format(date)
}

function formatSlot(slot) {
  if (!slot) return 'Slot details unavailable'
  return `${slot.type} ${slot.groupNumber} - ${slot.day}, ${slot.startTime}-${slot.endTime}${slot.room ? ` - ${slot.room}` : ''}`
}

function statusTone(status) {
  if (status === 'Approved') return 'success'
  if (status === 'Rejected') return 'danger'
  if (status === 'Pending') return 'warning'
  return 'neutral'
}

function conflictLabel(conflict) {
  return `${conflict.courseCode} ${conflict.type} ${conflict.groupNumber} - ${conflict.day}, ${conflict.startTime}-${conflict.endTime}`
}

function RequestDetails({ requestId, onClose }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getStaffSlotChangeRequest(requestId, { signal: controller.signal })
      .then(setData)
      .catch((loadError) => {
        if (loadError.name !== 'CanceledError' && loadError.name !== 'AbortError') {
          setError(loadError.response?.data?.message || 'Request details could not be loaded.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [requestId, reload])

  const request = data?.request
  const comparison = data?.comparison
  const course = request?.course

  return (
    <section className="panel mt-6" aria-labelledby="request-detail-heading">
      <div className="panel-header">
        <div>
          <h2 id="request-detail-heading">Request details</h2>
          {course && <p>{course.courseCode} - {course.name}</p>}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
      </div>

      <div className="panel-body">
        {loading ? <Loading label="Loading request details" />
          : error ? <ErrorNotice error={error} onRetry={() => setReload((value) => value + 1)} />
          : request ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{request.student?.fullName || 'Student'}</h3>
                  <p className="mt-1 text-sm text-muted">{request.student?.studentId} - {request.student?.email}</p>
                </div>
                <Badge tone={statusTone(request.status)}>{request.status}</Badge>
              </div>

              <dl className="detail-grid">
                <div><dt>Advisor</dt><dd>{request.student?.advisor?.fullName || 'Not assigned'}{request.student?.advisor?.email && <small>{request.student.advisor.email}</small>}</dd></div>
                <div><dt>Term</dt><dd>{[request.term?.season, request.term?.academicYear].filter(Boolean).join(' ') || 'Term unavailable'}</dd></div>
                <div><dt>Component</dt><dd>{request.componentType}</dd></div>
                <div><dt>Submitted</dt><dd>{formatDate(request.submittedAt)}</dd></div>
                <div><dt>Current slot</dt><dd>{formatSlot(request.currentSlot)}</dd></div>
                {request.preferenceNote && <div><dt>Student preference</dt><dd>{request.preferenceNote}</dd></div>}
                {request.responseNote && <div><dt>Staff response</dt><dd>{request.responseNote}</dd></div>}
              </dl>

              <div>
                <h3 className="mb-3 text-base font-semibold">Available slot comparison</h3>
                {!comparison?.scheduleAvailable && (
                  <div className="mb-3"><Notice title="Timetable comparison unavailable">The student's saved schedule could not be loaded, so clashes cannot be confirmed.</Notice></div>
                )}
                {!comparison?.alternatives?.length ? (
                  <EmptyState title="No alternative slots found">There are no other slots of this component in the course offering.</EmptyState>
                ) : (
                  <DataTable>
                    <thead>
                      <tr><th scope="col">Alternative slot</th><th scope="col">Remaining seats</th><th scope="col">Timetable clashes</th><th scope="col">Availability</th></tr>
                    </thead>
                    <tbody>
                      {comparison.alternatives.map((alternative) => (
                        <tr key={alternative.id}>
                          <td>{formatSlot(alternative)}</td>
                          <td>{alternative.remainingSeats}</td>
                          <td>
                            {alternative.conflicts.length
                              ? <ul className="m-0 list-disc pl-5">{alternative.conflicts.map((conflict, index) => <li key={`${conflict.courseCode}-${index}`}>{conflictLabel(conflict)}</li>)}</ul>
                              : comparison.scheduleAvailable ? 'None' : 'Unknown'}
                          </td>
                          <td>
                            <Badge tone={alternative.isAvailable ? 'success' : alternative.hasTimetableClash ? 'warning' : 'danger'}>
                              {alternative.isAvailable ? 'Available' : alternative.hasTimetableClash ? 'Clash' : comparison.scheduleAvailable ? 'Full' : 'Unconfirmed'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                )}
              </div>
            </div>
          ) : null}
      </div>
    </section>
  )
}

export default function StaffSlotChangeRequests() {
  const [options, setOptions] = useState(EMPTY_OPTIONS)
  const [optionsReload, setOptionsReload] = useState(0)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [search, setSearch] = useState('')
  const [requests, setRequests] = useState([])
  const [total, setTotal] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [optionsError, setOptionsError] = useState(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getStaffSlotChangeFilterOptions({ signal: controller.signal })
      .then(setOptions)
      .catch((loadError) => {
        if (loadError.name !== 'CanceledError' && loadError.name !== 'AbortError') {
          setOptionsError(loadError.response?.data?.message || 'Filter options could not be loaded.')
        }
      })
    return () => controller.abort()
  }, [optionsReload])

  useEffect(() => {
    const controller = new AbortController()
    const params = Object.fromEntries(Object.entries({ search: search.trim(), ...filters }).filter(([, value]) => value))
    setLoading(true)
    setError(null)
    getStaffSlotChangeRequests(params, { signal: controller.signal })
      .then((data) => {
        setRequests(data.requests || [])
        setTotal(data.total || 0)
      })
      .catch((loadError) => {
        if (loadError.name !== 'CanceledError' && loadError.name !== 'AbortError') {
          setError(loadError.response?.data?.message || 'Slot-change requests could not be loaded.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, filters, reload])

  const fields = useMemo(() => [
    { key: 'status', label: 'Status', all: 'All statuses', options: options.statuses.map((status) => ({ value: status, text: status })) },
    { key: 'advisorId', label: 'Advisor', all: 'All advisors', options: options.advisors.map((advisor) => ({ value: advisor.id, text: advisor.fullName || advisor.email })) },
    { key: 'courseId', label: 'Course', all: 'All courses', options: options.courses.map((course) => ({ value: course.id, text: `${course.courseCode} - ${course.name}` })) },
  ].map((field) => ({ ...field, value: filters[field.key] })), [options, filters])

  function changeFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function clearFilters() {
    setSearch('')
    setFilters(EMPTY_FILTERS)
  }

  const filtered = Boolean(search || Object.values(filters).some(Boolean))

  return (
    <div className="page">
      <PageHeader title="Slot-change requests" description="Review advising-student requests and compare the current slot with available alternatives." />

      {optionsError && <div className="mb-4"><ErrorNotice error={optionsError} title="Filters could not be loaded" onRetry={() => { setOptionsError(null); setOptionsReload((value) => value + 1) }} /></div>}

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search student ID, student name or course code"
        searchLabel="Search slot-change requests"
        fields={fields}
        onChange={changeFilter}
        onClear={clearFilters}
      />

      <div className="form-grid mb-4">
        <label className="field" htmlFor="submitted-from">
          <span className="field-label">Submitted from</span>
          <input id="submitted-from" type="date" value={filters.submittedFrom} onChange={(event) => changeFilter('submittedFrom', event.target.value)} />
        </label>
        <label className="field" htmlFor="submitted-to">
          <span className="field-label">Submitted to</span>
          <input id="submitted-to" type="date" value={filters.submittedTo} onChange={(event) => changeFilter('submittedTo', event.target.value)} />
        </label>
        <div className="flex items-end">
          <button type="button" className="btn btn-ghost" onClick={() => { changeFilter('submittedFrom', ''); changeFilter('submittedTo', '') }} disabled={!filters.submittedFrom && !filters.submittedTo}>Clear dates</button>
        </div>
      </div>

      {loading && requests.length === 0 ? <Loading label="Loading slot-change requests" />
        : error ? <ErrorNotice error={error} title="Slot-change requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : requests.length === 0 ? (
          <EmptyState title={filtered ? 'No requests match these filters' : 'No slot-change requests yet'}>
            {filtered ? 'Try changing the search or clearing a filter.' : 'Requests from your advising students will appear here.'}
          </EmptyState>
        ) : (
          <DataTable>
            <thead><tr><th scope="col">Student</th><th scope="col">Course and component</th><th scope="col">Current slot</th><th scope="col">Advisor</th><th scope="col">Status</th><th scope="col">Submitted</th></tr></thead>
            <tbody>
              {requests.map((request) => (
                <tr
                  key={request.id}
                  className={`is-clickable${selectedId === request.id ? ' is-selected' : ''}`}
                  tabIndex={0}
                  aria-expanded={selectedId === request.id}
                  aria-label={`Open request for ${request.student?.fullName || 'student'}`}
                  onClick={() => setSelectedId((current) => current === request.id ? '' : request.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setSelectedId((current) => current === request.id ? '' : request.id)
                    }
                  }}
                >
                  <td><span className="cell-title">{request.student?.fullName || 'Student'}</span><span className="cell-sub">{request.student?.studentId} - {request.student?.email}</span></td>
                  <td><span className="cell-title">{request.course?.courseCode || 'Course unavailable'}</span><span className="cell-sub">{request.componentType}</span></td>
                  <td>{formatSlot(request.currentSlot)}</td>
                  <td>{request.student?.advisor?.fullName || 'Not assigned'}</td>
                  <td><Badge tone={statusTone(request.status)}>{request.status}</Badge></td>
                  <td className="nowrap">{formatDate(request.submittedAt)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}

      {!loading && !error && <p className="count-note" role="status">{total} {total === 1 ? 'request' : 'requests'}</p>}
      {selectedId && <RequestDetails requestId={selectedId} onClose={() => setSelectedId('')} />}
    </div>
  )
}
