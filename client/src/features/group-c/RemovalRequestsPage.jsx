import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { CourseCell, PersonCell, StatusBadge, errorText, formatDate } from './shared'

// Coordinator page for mandatory course removals: list (Req 65), search (66), filter (67),
// open one request (68) and approve or reject it with a note (69).

const CASE_LABELS = {
  'first-makeup': 'Failed the first makeup',
  'second-makeup': 'Failed the second makeup',
  'over-157-hours': 'Over 157 credit hours',
  'restricted-pair': 'Restricted course pair',
}
const STATUS_OPTIONS = ['Pending', 'Approved', 'Rejected'].map((value) => ({ value, text: value }))
const emptyFilters = { status: '', advisor: '' }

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

  const s = request?.student
  return (
    <div className="page">
      <button type="button" className="back-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={onBack}><Icon name="arrow-left" />Back to removal requests</button>
      <PageHeader title="Removal request" description={request && `${request.course?.courseCode} · ${request.course?.name}`} actions={request && <StatusBadge status={request.status} />} />
      {error ? <ErrorNotice error={error} title="This request could not be loaded" />
        : !request ? <Loading label="Loading request…" />
        : (
          <div className="stack">
            <section className="panel">
              <div className="panel-header"><h2>Request</h2></div>
              <div className="panel-body">
                <dl className="detail-grid">
                  <div><dt>Case</dt><dd>{CASE_LABELS[request.caseType] || request.caseType}</dd></div>
                  <div><dt>Reason</dt><dd>{request.reason}</dd></div>
                  <div><dt>Advisor</dt><dd>{request.advisor?.fullName || '—'}{request.advisor?.email && <small>{request.advisor.email}</small>}</dd></div>
                  <div><dt>Sent</dt><dd>{formatDate(request.createdAt, true)}</dd></div>
                  <div><dt>Course</dt><dd>{request.course?.courseCode} · {request.course?.name}{request.course?.creditHours ? <small>{request.course.creditHours} credit hours</small> : null}</dd></div>
                  {request.course?.recommendedSemester && <div><dt>Recommended semester</dt><dd>{request.course.recommendedSemester}</dd></div>}
                </dl>
              </div>
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Student</h2></div>
              <div className="panel-body">
                <dl className="detail-grid">
                  <div><dt>Name</dt><dd>{s?.fullName || '—'}<small>{s?.studentId}</small></dd></div>
                  <div><dt>GUC email</dt><dd>{s?.email || '—'}</dd></div>
                  <div><dt>Major</dt><dd>{s?.major || '—'}</dd></div>
                  <div><dt>Semester</dt><dd>{s?.currentSemester ?? '—'}</dd></div>
                  <div><dt>Completed hours</dt><dd>{s?.completedHours ?? '—'}</dd></div>
                  <div><dt>Academic standing</dt><dd>{s?.academicStanding || '—'}</dd></div>
                  <div><dt>Advising reason</dt><dd>{s?.advisingReason || '—'}</dd></div>
                </dl>
              </div>
            </section>
            <section className="panel">
              <div className="panel-header"><h2>Decision</h2></div>
              <div className="panel-body">
                {request.status === 'Pending' ? (
                  <>
                    <div className="field">
                      <label className="field-label" htmlFor="removal-note">Response note</label>
                      <textarea id="removal-note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} placeholder="Sent to the advisor and the student with your decision" />
                    </div>
                    <div className="form-actions">
                      <button type="button" className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => decide('Approved')}>Approve removal</button>
                      <button type="button" className="btn btn-danger" disabled={busy || !note.trim()} onClick={() => decide('Rejected')}>Reject</button>
                    </div>
                  </>
                ) : (
                  <dl className="detail-grid">
                    <div><dt>Decision</dt><dd><StatusBadge status={request.status} /></dd></div>
                    <div><dt>Note</dt><dd>{request.responseNote || '—'}</dd></div>
                    <div><dt>Decided</dt><dd>{formatDate(request.decidedAt, true)}{request.decidedBy?.fullName && <small>by {request.decidedBy.fullName}</small>}</dd></div>
                  </dl>
                )}
                {result && <div style={{ marginTop: 16 }}><Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice></div>}
              </div>
            </section>
          </div>
        )}
    </div>
  )
}

export default function RemovalRequestsPage() {
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [dates, setDates] = useState({ from: '', to: '' })
  // Advisors seen in any result so far; the filter needs their ids.
  const [advisors, setAdvisors] = useState(new Map())
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const params = { q: search.trim() || undefined, ...filters, ...dates }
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
  }, [search, filters, dates, reload])

  if (selectedId) return <RequestView id={selectedId} onBack={() => setSelectedId('')} onDecided={() => setReload((value) => value + 1)} />

  const fields = [
    { key: 'status', label: 'Status', all: 'All statuses', options: STATUS_OPTIONS },
    { key: 'advisor', label: 'Advisor', all: 'All advisors', options: [...advisors.values()].map((advisor) => ({ value: advisor._id, text: advisor.fullName || advisor.email })) },
  ].map((field) => ({ ...field, value: filters[field.key] }))

  return (
    <div className="page">
      <PageHeader title="Mandatory course removals" description="Requests from advisors to remove a mandatory course from an advising student’s list. Open one to approve or reject it." />

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by student ID, course code, advisor name or email"
        fields={fields}
        onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
        onClear={() => { setSearch(''); setFilters(emptyFilters); setDates({ from: '', to: '' }) }}
      />
      <div className="toolbar">
        <label className="field" style={{ maxWidth: 200 }}><span className="field-label">Sent from</span><input type="date" value={dates.from} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></label>
        <label className="field" style={{ maxWidth: 200 }}><span className="field-label">Sent to</span><input type="date" value={dates.to} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></label>
      </div>

      {error ? <ErrorNotice error={error} title="Removal requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !requests ? <Loading label="Loading requests…" />
        : requests.length === 0 ? <EmptyState title="No removal requests match">Try a different search, or remove a filter.</EmptyState>
        : (
          <DataTable>
            <thead><tr><th scope="col">Student</th><th scope="col">Course</th><th scope="col">Case</th><th scope="col">Advisor</th><th scope="col">Status</th><th scope="col">Sent</th></tr></thead>
            <tbody>{requests.map((request) => (
              <tr key={request._id} className="is-clickable" tabIndex={0} aria-label={`Open the request for ${request.student?.studentId}`}
                onClick={() => setSelectedId(request._id)}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(request._id) } }}>
                <PersonCell person={request.student} sub={request.student?.studentId} />
                <CourseCell course={request.course} />
                <td>{CASE_LABELS[request.caseType] || request.caseType}</td>
                <PersonCell person={request.advisor} />
                <td><StatusBadge status={request.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(request.createdAt)}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
      {requests && !error && <p className="count-note" role="status">{requests.length} {requests.length === 1 ? 'request' : 'requests'}</p>}
    </div>
  )
}
