import DataTable from '../../components/DataTable'
import { Badge } from '../../components/ui'
import { formatDate, formatWorkflowAction } from '../student-workflow/studentFormat.js'

const TONES = { PROCESSED: 'success', REOPENED: 'warning' }

// The schedule history entries, one row each. Pass `onOpenStudent` to make a row open that student.
// The history is only ever read here: entries cannot be edited or deleted.
function ScheduleHistoryTable({ entries, onOpenStudent }) {
  return (
    <DataTable layout="list" paginate={false}>
      <thead>
        <tr>
          <th scope="col">Student ID</th>
          <th scope="col">Action</th>
          <th scope="col">Version</th>
          <th scope="col">Done by</th>
          <th scope="col">Role</th>
          <th scope="col">Date and time</th>
          <th scope="col">Reopening reason</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const open = onOpenStudent && (() => onOpenStudent(entry.student.id))
          return (
            <tr
              key={entry.id}
              {...(open && {
                className: 'is-clickable',
                tabIndex: 0,
                'aria-label': `Open ${entry.student.fullName ?? entry.student.studentId}`,
                onClick: open,
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    open()
                  }
                },
              })}
            >
              <td className="nowrap"><span className="cell-title">{entry.student.studentId ?? '—'}</span>{entry.student.fullName && <span className="cell-sub">{entry.student.fullName}</span>}</td>
              <td><Badge tone={TONES[entry.action]}>{formatWorkflowAction(entry.action || entry.actionLabel)}</Badge></td>
              <td className="nowrap">{entry.scheduleVersion ? `Version ${entry.scheduleVersion}` : '—'}</td>
              <td>{entry.staff ? <><span className="cell-title">{entry.staff.fullName}</span><span className="cell-sub">{entry.staff.email ?? '—'}</span></> : '—'}</td>
              <td className="nowrap">{entry.staff?.role ?? '—'}</td>
              <td className="nowrap">{formatDate(entry.completedAt)}</td>
              <td>{entry.reopeningReason ?? '—'}</td>
            </tr>
          )
        })}
      </tbody>
    </DataTable>
  )
}

export default ScheduleHistoryTable
