import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import Icon from '../../components/Icon'
import { ReviewPanel, StudentCell } from '../../components/staff-records/RecordControls'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { CourseCell, StatusBadge, errorText, formatDate } from './shared'


const CASE_LABELS = {
  'first-makeup': 'Failed the first makeup',
  'second-makeup': 'Failed the second makeup',
  'over-157-hours': 'Over 157 credit hours',
  'restricted-pair': 'Restricted course pair',
}
const STATUS_OPTIONS = ['Pending', 'Approved', 'Rejected'].map((value) => ({ value, text: value }))
const emptyFilters = { status: '', advisor: '', from: '', to: '' }

function RequestView({ id, onBack, onDecided }) {
  const [request, setRequest] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  useEffect(() => {
    api.get(`/mandatory-removals/${id}`).then(({ data }) => setRequest(data.request)).catch((loadError) => setError(errorText(loadError)))
  }, [id])

  async function decide(decision) {
    setBusy(true); setResult(null)
    try {
      const { data } = await api.patch(`/mandatory-removals/${id}/decision`, { decision, responseNote: note.trim() }, { feedback: false })
      setRequest((current) => ({ ...current, ...data.request, student: current.student, course: current.course, advisor: current.advisor }))
      setResult({ ok: true, text: `${data.message}. The advisor and the student were notified.`
        + (data.draftsUpdated ? ` The course was taken out of ${data.draftsUpdated} unprocessed draft schedule(s).` : '')
        + (data.draftWarning ? ` ${data.draftWarning}` : '') })
      onDecided()
    } catch (decideError) {
      setResult({ ok: false, text: errorText(decideError) })
    } finally { setBusy(false) }
  }

  const student = request?.student
  const course = request?.course
  const studentFacts = [
    ['Major', student?.major],
    ['Semester', student?.currentSemester],
    ['Completed hours', student?.completedHours],
    ['Academic standing', student?.academicStanding],
    ['Advising reason', student?.advisingReason],
  ]

  return (
    <div className="page oversight-page staff-records">
      <button type="button" className="back-link" disabled={busy} onClick={onBack}><Icon name="arrow-left" />Back to removal requests</button>
      <PageHeader title="Mandatory course removal"
        description={request && [student?.fullName, student?.studentId, course?.courseCode, course?.name].filter(Boolean).join(' · ')}
        actions={request && <StatusBadge status={request.status} />} />
      {error ? <ErrorNotice error={error} title="This request could not be loaded" />
        : !request ? <Loading label="Loading request…" />
        : <div className="staff-review-grid removal-review-grid">
          <ReviewPanel title="Reason for removal">
            <dl className="detail-grid">
              <div><dt>Removal policy</dt><dd>{CASE_LABELS[request.caseType] || request.caseType}</dd></div>
              <div><dt>Advisor’s reason</dt><dd>{request.reason || 'No reason provided.'}</dd></div>
              <div><dt>Submitted by</dt><dd>{request.advisor?.fullName}<small>{request.advisor?.email}</small></dd></div>
              <div><dt>Submitted on</dt><dd>{formatDate(request.createdAt, true)}</dd></div>
            </dl>
          </ReviewPanel>
          <ReviewPanel title={request.status === 'Pending' ? 'Your decision' : 'Recorded decision'}>
            {request.status === 'Pending' ? <>
              <label className="field" htmlFor="removal-note"><span className="field-label">Note to the advisor and student (required)</span>
                <textarea id="removal-note" required rows={3} value={note} onChange={event => setNote(event.target.value)}
                  disabled={busy} placeholder="Explain why you approve or reject the removal" />
              </label>
              <div className="form-actions">
                <button type="button" className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => decide('Approved')}>Approve removal</button>
                <button type="button" className="btn btn-danger" disabled={busy || !note.trim()} onClick={() => decide('Rejected')}>Reject removal</button>
              </div>
            </> : <dl className="detail-grid">
              <div><dt>Response note</dt><dd>{request.responseNote || 'No response note.'}</dd></div>
              <div><dt>Decided on</dt><dd>{formatDate(request.decidedAt, true)}<small>{request.decidedBy?.fullName}</small></dd></div>
            </dl>}
            {result && <Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice>}
          </ReviewPanel>
          <section className="panel staff-wide">
            <header className="panel-header"><h2>Student and course details</h2></header>
            <dl className="panel-body detail-grid">
              <div><dt>Student email</dt><dd>{student?.email || '—'}</dd></div>
              {studentFacts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
              <div><dt>Course credit hours</dt><dd>{course?.creditHours ?? '—'}</dd></div>
              <div><dt>Recommended semester</dt><dd>{course?.recommendedSemester ?? '—'}</dd></div>
            </dl>
          </section>
        </div>}
    </div>
  )
}

export default function RemovalRequestsPage() {
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [advisors, setAdvisors] = useState(new Map())
  const [selectedId, setSelectedId] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to)

  useEffect(() => {
    if (invalidRange) return
    const controller = new AbortController()
    const params = { q: search.trim() || undefined, ...filters }
    Object.keys(params).forEach((key) => { if (!params[key]) delete params[key] })
    api.get('/mandatory-removals', { params, signal: controller.signal })
      .then(({ data }) => {
        setRequests(data.requests || []); setError('')
        setAdvisors((current) => {
          const next = new Map(current)
          for (const item of data.requests || []) if (item.advisor?._id) next.set(item.advisor._id, item.advisor)
          return next
        })
      })
      .catch((loadError) => { if (!controller.signal.aborted) setError(errorText(loadError)) })
    return () => controller.abort()
  }, [search, filters, invalidRange, reload])

  useEffect(() => { setPage(1) }, [search, filters])

  if (selectedId) return <RequestView id={selectedId} onBack={() => setSelectedId('')} onDecided={() => setReload((value) => value + 1)} />

  const fields = [
    { key: 'status', label: 'Status', all: 'All statuses', options: STATUS_OPTIONS },
    { key: 'advisor', label: 'Advisor', all: 'All advisors', options: [...advisors.values()].map((advisor) => ({ value: advisor._id, text: advisor.fullName || advisor.email })) },
    { key: 'from', type: 'date', label: 'Sent from', max: filters.to || undefined },
    { key: 'to', type: 'date', label: 'Sent to', min: filters.from || undefined },
  ].map((field) => ({ ...field, value: filters[field.key] }))
  const pageRequests = requests?.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="page oversight-page staff-records">
      <PageHeader title="Mandatory course removals" description="Select a request to review the advisor’s reason and record your decision." />

      <FilterBar
        search={search}
        onSearch={setSearch}
        searchDelay={250}
        searchChip
        searchLabel="Search removal requests"
        placeholder="Search by student ID, course code, advisor name or email"
        fields={fields}
        onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
        onClear={() => { setSearch(''); setFilters(emptyFilters) }}
      />

      {invalidRange ? <Notice tone="error">The end date must be on or after the start date.</Notice>
        : error ? <ErrorNotice error={error} title="Removal requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !requests ? <Loading label="Loading requests…" />
        : requests.length === 0 ? <EmptyState title="No removal requests match">Try a different search, or remove a filter.</EmptyState>
        : (
          <DataTable layout="list" paginate={false}>
            <thead><tr><th scope="col">Student</th><th scope="col">Course</th><th scope="col">Removal case</th><th scope="col">Status</th></tr></thead>
            <tbody>{pageRequests.map((request) => (
              <tr key={request._id} className="is-clickable" onClick={() => setSelectedId(request._id)}>
                <StudentCell student={request.student} label={`Open removal request for ${request.student?.studentId}`} onOpen={() => setSelectedId(request._id)} />
                <CourseCell course={request.course} />
                <td>{CASE_LABELS[request.caseType] || request.caseType}<span className="cell-sub">{request.advisor?.fullName || request.advisor?.email}</span></td>
                <td><StatusBadge status={request.status} /><span className="cell-sub">{formatDate(request.createdAt)}</span></td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
      {requests && !error && !invalidRange && <Pagination page={page} pageSize={pageSize} totalItems={requests.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} noun="removal requests" />}
    </div>
  )
}
