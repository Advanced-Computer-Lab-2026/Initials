import { useEffect, useState } from 'react'
import api from '../../api/axios'
import Icon from '../../components/Icon'
import DataTable from '../../components/DataTable'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { ReviewPanel, StudentCell } from '../../components/staff-records/RecordControls'
import { CourseCell, StatusBadge, errorText, formatDate } from './shared'


const STATUSES = ['Pending', 'Approved', 'Rejected']

function ReviewPage({ request, onClose, onReviewed }) {
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function review(status) {
    setBusy(true)
    setError('')
    try {
      await api.patch(`/exit-exam-requests/${request._id}`, { status, coordinatorResponse: response.trim() }, { feedback: false })
      onReviewed(status)
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }

  return (
    <div className="page oversight-page staff-records">
      <button type="button" className="back-link" disabled={busy} onClick={onClose}><Icon name="arrow-left" />Back to exit exam requests</button>
      <PageHeader title="Exit exam request" description={request.student?.fullName} actions={<StatusBadge status={request.status} />} />
      <div className="staff-review-grid">
        <ReviewPanel title="Request details">
          <dl className="detail-grid">
            <div><dt>Student</dt><dd>{request.student?.fullName}<small>{request.student?.studentId}</small></dd></div>
            <div><dt>Course</dt><dd>{request.course?.courseCode}<small>{request.course?.name}</small></dd></div>
            <div><dt>Advisor</dt><dd>{request.advisor?.fullName}<small>{request.advisor?.email}</small></dd></div>
            <div><dt>Submitted</dt><dd>{formatDate(request.createdAt, true)}</dd></div>
          </dl>
          <p className="staff-reason"><strong>Reason for requesting an exam</strong>{request.reason}</p>
        </ReviewPanel>
        <ReviewPanel title={request.status === 'Pending' ? 'Your decision' : 'Recorded decision'}>
          {request.status === 'Pending' ? (
            <div className="stack" style={{ gap: 8 }}>
              <label className="field">Note to the advisor and student (required)
                <textarea rows={3} required maxLength={1000} value={response} onChange={(event) => setResponse(event.target.value)} disabled={busy} placeholder="Explain your decision" />
              </label>
              {error && <ErrorNotice error={error} title="Decision could not be saved" />}
              <div className="form-actions">
                <button type="button" className="btn btn-primary" disabled={busy || !response.trim()} onClick={() => review('Approved')}>Approve</button>
                <button type="button" className="btn btn-danger" disabled={busy || !response.trim()} onClick={() => review('Rejected')}>Reject</button>
              </div>
            </div>
          ) : (
            <>
              {request.coordinatorResponse && <div><h3>Coordinator response</h3><p>{request.coordinatorResponse}</p></div>}
            </>
          )}
        </ReviewPanel>
      </div>
    </div>
  )
}

export default function ExitExamReviewsPage() {
  const [status, setStatus] = useState('Pending')
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setRequests(null); setError('')
    api.get('/exit-exam-requests', { params: status ? { status } : {}, signal: controller.signal })
      .then(({ data }) => setRequests(data.requests || []))
      .catch((loadError) => { if (!controller.signal.aborted) setError(errorText(loadError)) })
    return () => controller.abort()
  }, [status, reload])

  if (selected) return <ReviewPage request={selected} onClose={() => setSelected(null)} onReviewed={decision => {
    setNotice(`Exit exam request for ${selected.student?.fullName || selected.student?.studentId} ${decision.toLowerCase()}.`)
    setSelected(null)
    setReload(value => value + 1)
  }} />

  return (
    <div className="page oversight-page staff-records">
      <PageHeader title="Exit exam requests" description="Select a request to review the course and respond to the advisor and student." />

        <div className="segmented" role="group" aria-label="Request status">
          {[...STATUSES, ''].map((value) => (
            <button key={value || 'all'} type="button" aria-pressed={status === value} onClick={() => { setStatus(value); setNotice('') }}>{value || 'All'}</button>
          ))}
        </div>
      {notice && <Notice tone="success">{notice}</Notice>}

      {error ? <ErrorNotice error={error} title="Exit exam requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !requests ? <Loading label="Loading requests…" />
        : requests.length === 0 ? <EmptyState title={status === 'Pending' ? 'Nothing waiting for review' : 'No requests'} />
        : (
          <DataTable layout="list" noun="exit exam requests">
            <thead><tr><th>Student</th><th>Course</th><th>Advisor</th><th>Decision</th></tr></thead>
            <tbody>{requests.map(request => <tr key={request._id} className="is-clickable" onClick={() => setSelected(request)}>
              <StudentCell student={request.student} label={`Open exit exam request for ${request.student?.studentId}`} onOpen={() => setSelected(request)} />
              <CourseCell course={request.course} />
              <td>{request.advisor?.fullName || request.advisor?.email}<span className="cell-sub">{formatDate(request.createdAt)}</span></td>
              <td><StatusBadge status={request.status} /></td>
            </tr>)}</tbody>
          </DataTable>
        )}

    </div>
  )
}
