const formatDate = (value) => value ? new Date(value).toLocaleDateString() : 'Not recorded'

// Rows come from the server's advisor history: one per student the advisor has advised.
export default function AdvisorHistoryTable({ history, emptyText }) {
  if (history.length === 0) return <div className="portal-state">{emptyText}</div>
  return <div className="users-table-wrap"><table className="users-table"><thead><tr><th>Student</th><th>Student ID</th><th>Assigned</th><th>Unassigned</th><th>Status</th></tr></thead>
    <tbody>{history.map((row) => <tr key={row.id}>
      <td><strong>{row.student?.fullName || 'Removed student'}</strong><small>{row.student?.email}</small></td>
      <td>{row.student?.studentId || '-'}</td>
      <td>{formatDate(row.assignedAt)}</td>
      <td>{row.isCurrent ? '-' : formatDate(row.unassignedAt)}</td>
      <td><span className="users-role">{row.isCurrent ? 'Current' : 'Past'}</span></td>
    </tr>)}</tbody>
  </table></div>
}
