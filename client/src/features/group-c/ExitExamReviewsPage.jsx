import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import { CourseCell, PersonCell, StatusBadge, errorText, formatDate } from './shared'

// Coordinator page for exit exam requests (Req 109): approve or reject each one with a response.

const STATUSES = ['Pending', 'Approved', 'Rejected']

function ReviewRow({ request, onReviewed }) {
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)

  async function review(status) {
    setBusy(true)
    try {
      await api.patch(`/exit-exam-requests/${request._id}`, { status, coordinatorResponse: response.trim() })
      onReviewed()
    } catch { /* the toast shows the reason */ } finally { setBusy(false) }
  }

  return (
    <tr>
      <PersonCell person={request.student} sub={request.student?.studentId} />
      <CourseCell course={request.course} />
      <td>{request.reason}</td>
      <PersonCell person={request.advisor} />
      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(request.createdAt)}</td>
      <td style={{ minWidth: 260 }}>
        {request.status === 'Pending' ? (
          <div className="stack" style={{ gap: 8 }}>
            <textarea rows={2} aria-label={`Response for ${request.student?.studentId}`} value={response} onChange={(event) => setResponse(event.target.value)} disabled={busy} placeholder="Response to the advisor and student" />
            <div className="row-actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !response.trim()} onClick={() => review('Approved')}>Approve</button>
              <button type="button" className="btn btn-danger btn-sm" disabled={busy || !response.trim()} onClick={() => review('Rejected')}>Reject</button>
            </div>
          </div>
        ) : (
          <>
            <StatusBadge status={request.status} />
            {request.coordinatorResponse && <span className="cell-sub">{request.coordinatorResponse}</span>}
          </>
        )}
      </td>
    </tr>
  )
}

export default function ExitExamReviewsPage() {
  const [status, setStatus] = useState('Pending')
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setRequests(null); setError('')
    api.get('/exit-exam-requests', { params: status ? { status } : {}, signal: controller.signal })
      .then(({ data }) => setRequests(data.requests || []))
      .catch((loadError) => { if (!controller.signal.aborted) setError(errorText(loadError)) })
    return () => controller.abort()
  }, [status, reload])

  return (
    <div className="page">
      <PageHeader title="Exit exam requests" description="Advisors ask for an exit exam when a student’s single remaining failed course cannot be repeated in an upcoming term." />

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Status">
          {[...STATUSES, ''].map((value) => (
            <button key={value || 'all'} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{value || 'All'}</button>
          ))}
        </div>
      </div>

      {error ? <ErrorNotice error={error} title="Exit exam requests could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !requests ? <Loading label="Loading requests…" />
        : requests.length === 0 ? <EmptyState title={status === 'Pending' ? 'Nothing waiting for review' : 'No requests'} />
        : (
          <DataTable>
            <thead><tr><th scope="col">Student</th><th scope="col">Course</th><th scope="col">Reason</th><th scope="col">Advisor</th><th scope="col">Sent</th><th scope="col">Decision</th></tr></thead>
            <tbody>{requests.map((request) => <ReviewRow key={request._id} request={request} onReviewed={() => setReload((value) => value + 1)} />)}</tbody>
          </DataTable>
        )}
    </div>
  )
}
