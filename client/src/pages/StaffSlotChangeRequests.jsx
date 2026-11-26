import { useEffect, useMemo, useState } from 'react'
import {
  getStaffSlotChangeFilterOptions,
  getStaffSlotChangeRequest,
  getStaffSlotChangeRequests,
  approveSlotChangeRequest,
  rejectSlotChangeRequest,
} from '../api/slotChangeRequests'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import DataTable from '../components/DataTable'
import FilterBar from '../components/FilterBar'
import PaginatedList from '../components/PaginatedList'
import Icon from '../components/Icon'
import './StaffSlotChangeRequests.css'

const EMPTY_OPTIONS = { statuses: [], advisors: [], courses: [] }
const EMPTY_FILTERS = { status: '', advisorId: '', courseId: '', submittedDate: '' }
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateTimeFormat.format(date)
}

function formatSlot(slot) {
  if (!slot) return 'Slot details unavailable'
  return `${slot.day}, ${slot.startTime}–${slot.endTime} · Group ${slot.groupNumber}${slot.room ? ` · Room ${slot.room}` : ''}`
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

function RequestDetails({ requestId, onApproved }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  const [selectedSlotId, setSelectedSlotId] = useState('')
  const [approving, setApproving] = useState(false)
  const [decisionType, setDecisionType] = useState('approve')
  const [approvalError, setApprovalError] = useState('')
  const [approvedMessage, setApprovedMessage] = useState('')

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
  const selectedSlot = comparison?.alternatives?.find(slot => slot.id === selectedSlotId)
  async function decide(decision) {
    if (approving || request?.status !== 'Pending' || (decision === 'approve' && !selectedSlot?.isAvailable)) return
    setDecisionType(decision); setApproving(true); setApprovalError(''); setApprovedMessage('')
    try {
      const result = decision === 'approve'
        ? await approveSlotChangeRequest(request.student.id, request.id, request.term.id, selectedSlotId)
        : await rejectSlotChangeRequest(request.student.id, request.id, request.term.id)
      setData(current => ({ ...current, request: { ...current.request, status: decision === 'approve' ? 'Approved' : 'Rejected', responseNote: decision === 'approve' ? 'Slot changed' : '', ...(decision === 'approve' ? { replacementSlot: selectedSlot } : {}) } }))
      setApprovedMessage(result.message)
      setSelectedSlotId('')
      onApproved?.()
    } catch (err) {
      const validation = err.response?.data?.validation?.issues?.filter(issue => issue.blocksReady !== false).map(issue => issue.message).filter(Boolean) || []
      setApprovalError([err.response?.data?.message || 'The decision could not be confirmed. Refresh the request before trying again.', ...validation].join(' '))
    } finally { setApproving(false) }
  }

  return (
    <section className="panel slot-request-details" aria-labelledby="request-detail-heading">
      <div className="panel-header">
        <div>
          <h2 id="request-detail-heading">Session-change request</h2>
          {course && <p>{course.courseCode} - {course.name}</p>}
        </div>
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

              <section className="request-summary-section"><h3>Request information</h3><dl className="detail-grid">
                <div><dt>Advisor</dt><dd>{request.student?.advisor?.fullName || 'Not assigned'}{request.student?.advisor?.email && <small>{request.student.advisor.email}</small>}</dd></div>
                <div><dt>Term</dt><dd>{[request.term?.season, request.term?.academicYear].filter(Boolean).join(' ') || 'Term unavailable'}</dd></div>
                <div><dt>Session type</dt><dd className="capitalize">{request.componentType}</dd></div>
                <div><dt>Submitted</dt><dd>{formatDate(request.submittedAt)}</dd></div>
                <div className="request-current-session"><dt>Assigned session</dt><dd>{formatSlot(request.currentSlot)}</dd></div>
                {request.preferenceNote && <div><dt>Student preference</dt><dd>{request.preferenceNote}</dd></div>}
                {request.responseNote && <div><dt>Staff response</dt><dd>{request.responseNote}</dd></div>}
              </dl></section>

              <div>
                <div className="slot-alternatives-heading"><h3 className="text-base font-semibold">Alternative sessions</h3>{request.status === 'Pending' && <div className="slot-decision-actions"><button type="button" className="btn btn-primary btn-sm" onClick={() => decide('approve')} disabled={approving || !selectedSlot?.isAvailable}><Icon name="check" />{approving && decisionType === 'approve' ? 'Approving…' : 'Approve'}</button><button type="button" className="btn btn-danger btn-sm" onClick={() => decide('reject')} disabled={approving}><Icon name="close" />{approving && decisionType === 'reject' ? 'Rejecting…' : 'Reject'}</button></div>}</div>
                {request.status === 'Pending' && <p className="slot-selection-hint">Select an available session to approve.</p>}
                {approvalError && <div className="mb-3"><ErrorNotice title={decisionType === 'approve' ? 'Request could not be approved' : 'Request could not be rejected'} error={approvalError} /></div>}
                {approvedMessage && <div className="mb-3"><Notice tone="success" title={request.status === 'Approved' ? 'Request approved' : 'Request rejected'}>{approvedMessage}</Notice></div>}
                {!comparison?.scheduleAvailable && (
                  <div className="mb-3"><Notice title="Timetable comparison unavailable">The student's saved schedule could not be loaded, so clashes cannot be confirmed.</Notice></div>
                )}
                {!comparison?.alternatives?.length ? (
                  <EmptyState title="No alternative slots found">There are no other slots of this component in the course offering.</EmptyState>
                ) : (
                  <DataTable paginate defaultPageSize={5} pageSizes={[5, 10, 20]} noun="sessions">
                    <thead>
                      <tr><th scope="col">Session</th><th scope="col">Seats left</th><th scope="col">Schedule conflicts</th><th scope="col">Availability</th></tr>
                    </thead>
                    <tbody>
                      {comparison.alternatives.map((alternative) => (
                        <tr key={alternative.id} className={selectedSlotId === alternative.id ? 'slot-alternative-selected' : ''} onClick={() => { if (request.status === 'Pending' && alternative.isAvailable && !approving) { setSelectedSlotId(alternative.id); setApprovalError('') } }}>
                          <td>{request.status === 'Pending' ? <label className="slot-alternative-choice"><input type="radio" name="replacement-session" value={alternative.id} checked={selectedSlotId === alternative.id} disabled={approving || !alternative.isAvailable} onChange={() => { setSelectedSlotId(alternative.id); setApprovalError('') }} /><span>{formatSlot(alternative)}</span></label> : formatSlot(alternative)}</td>
                          <td>{alternative.remainingSeats}</td>
                          <td>
                            <ul className="slot-conflict-list">{alternative.conflicts.length
                              ? alternative.conflicts.map((conflict, index) => <li key={`${conflict.courseCode}-${index}`}>{conflictLabel(conflict)}</li>)
                              : <li>{comparison.scheduleAvailable ? 'No conflicts' : 'Not checked'}</li>}</ul>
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
    const { submittedDate, ...otherFilters } = filters
    const params = Object.fromEntries(Object.entries({ search: search.trim(), ...otherFilters, submittedFrom: submittedDate, submittedTo: submittedDate }).filter(([, value]) => value))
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
    { key: 'submittedDate', type: 'date', label: 'Submitted date' },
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
      {selectedId ? <>
        <button type="button" className="back-link" onClick={() => setSelectedId('')}><Icon name="arrow-left" />Back to slot-change requests</button>
        <RequestDetails key={selectedId} requestId={selectedId} onApproved={() => setReload(value => value + 1)} />
      </> : <>
      <PageHeader title="Slot-change requests" description="Select a request to compare available slots." />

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

      {loading && requests.length === 0 ? <Loading label="Loading slot-change requests" />
        : error ? <ErrorNotice error={error} title="Slot-change requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : requests.length === 0 ? (
          <EmptyState title={filtered ? 'No requests match these filters' : 'No slot-change requests yet'}>
            {filtered ? 'Try changing the search or clearing a filter.' : 'Requests from your advising students will appear here.'}
          </EmptyState>
        ) : (
          <PaginatedList defaultPageSize={5} showPageSize={false} className="slot-request-list" noun="requests">
              {requests.map((request) => (
                <button type="button"
                  key={request.id}
                  className="slot-request-list-item"
                  aria-label={`Open request for ${request.student?.fullName || 'student'}`}
                  onClick={() => { setSelectedId(request.id); window.scrollTo({ top: 0, behavior: 'instant' }) }}
                >
                  <span className="slot-request-person"><strong>{request.student?.fullName || 'Student'}</strong><span>{request.student?.email}</span></span>
                  <span className="slot-request-field"><small>Student ID</small><strong>{request.student?.studentId}</strong></span>
                  <span className="slot-request-field"><small>Course</small><strong>{request.course?.courseCode || 'Course unavailable'}</strong><span>{request.componentType}</span></span>
                  <span className="slot-request-status"><Badge tone={statusTone(request.status)}>{request.status}</Badge><Icon name="chevron-right" /></span>
                  <span className="slot-request-meta"><span><small>Current slot</small>{formatSlot(request.currentSlot)}</span><span><small>Advisor</small>{request.student?.advisor?.fullName || 'Not assigned'}</span><span><small>Submitted</small>{formatDate(request.submittedAt)}</span></span>
                </button>
              ))}
          </PaginatedList>
        )}

      {!loading && !error && <p className="count-note" role="status">{total} {total === 1 ? 'request' : 'requests'}</p>}
      </>}
    </div>
  )
}
