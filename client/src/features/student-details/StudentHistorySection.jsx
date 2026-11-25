import { useEffect, useState } from 'react'
import { fetchStudentDetails } from '../student-workflow/studentWorkflowApi'
import { formatDate, formatWorkflowAction } from '../student-workflow/studentFormat'
import PaginatedList from '../../components/PaginatedList'
import { Badge, EmptyState, ErrorNotice, Loading } from '../../components/ui'

export default function StudentHistorySection({ studentId, section }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setData(null); setError('')
    fetchStudentDetails(studentId, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [studentId, reload])

  if (error) return <ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} />
  if (!data) return <Loading label="Loading history…" />
  const processing = section === 'schedule-history'
  const entries = processing ? data.scheduleHistory : data.history
  if (!entries.length) return <EmptyState title={processing ? 'No processing history yet' : 'No scheduling activity yet'}>{processing ? 'Entries appear when the schedule is processed or reopened.' : 'Scheduling actions will appear here.'}</EmptyState>

  return <section className="panel student-activity" aria-label={processing ? 'Processing history' : 'Scheduling activity'}>
    <PaginatedList noun="entries" defaultPageSize={5} pageSizes={[5, 10, 20]} className="activity-list" role="list">
      {entries.map((entry, index) => <article className="activity-entry" role="listitem" key={entry.id}>
        <div className="activity-marker" aria-label={`Step ${index + 1}`}>{index + 1}</div>
        <div className="activity-main"><div className="activity-title"><h3>{formatWorkflowAction(entry.action || entry.actionLabel)}</h3>{processing ? entry.scheduleVersion && <Badge plain>Version {entry.scheduleVersion}</Badge> : entry.status && <Badge plain>{entry.status}</Badge>}</div>
          <p>{processing ? entry.staff?.fullName || 'Staff not recorded' : entry.performedBy?.name || 'Staff not recorded'}<span>{processing ? entry.staff?.role : entry.performedBy?.role}</span></p>
          {processing && <div className="activity-record-meta"><span>Student {entry.student?.studentId || data.studentId}</span>{entry.staff?.email && <span>{entry.staff.email}</span>}</div>}
          {(entry.reopeningReason || entry.reason) && <p className="activity-reason"><span>Reason</span>{entry.reopeningReason || entry.reason}</p>}
        </div>
        <time dateTime={entry.completedAt || undefined}>{formatDate(entry.completedAt)}</time>
      </article>)}
    </PaginatedList>
  </section>
}
