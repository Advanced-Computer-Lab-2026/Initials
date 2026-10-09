import DataTable from './DataTable'
import { Badge, EmptyState } from './ui'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const formatDate = (value) => value ? dateFormat.format(new Date(value)) : 'Not recorded'

// Rows come from the server's advisor history: one per student the advisor has advised.
export default function AdvisorHistoryTable({ history, emptyText }) {
  if (history.length === 0) return <EmptyState boxed={false} title="No advising history">{emptyText}</EmptyState>
  return (
    <DataTable flush>
      <thead><tr><th scope="col">Student</th><th scope="col">Student ID</th><th scope="col">From</th><th scope="col">Until</th><th scope="col">Status</th></tr></thead>
      <tbody>{history.map((row) => (
        <tr key={row.id}>
          <td><span className="cell-title">{row.student?.fullName || 'Removed student'}</span><span className="cell-sub">{row.student?.email}</span></td>
          <td>{row.student?.studentId || '—'}</td>
          <td>{formatDate(row.assignedAt)}</td>
          <td>{row.isCurrent ? '—' : formatDate(row.unassignedAt)}</td>
          <td><Badge tone={row.isCurrent ? 'success' : 'neutral'}>{row.isCurrent ? 'Current' : 'Past'}</Badge></td>
        </tr>
      ))}</tbody>
    </DataTable>
  )
}
