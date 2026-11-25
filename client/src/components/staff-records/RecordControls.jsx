import { Link } from 'react-router-dom'
import Icon from '../Icon'
import './StaffRecords.css'

export function ReviewPanel({ title, children }) {
  return <section className="panel">
    <header className="panel-header"><h2>{title}</h2></header>
    <div className="panel-body">{children}</div>
  </section>
}

// The row handles pointer clicks. The student's name is its keyboard entry point.
export function StudentCell({ student, onOpen, label, to }) {
  const content = <>{student?.fullName || student?.email || 'Unknown student'}<Icon name="chevron-right" /></>
  return <td>
    {to ? <Link className="staff-record-name" aria-label={label} to={to} onClick={event => event.stopPropagation()}>{content}</Link>
      : <button type="button" className="staff-record-name" aria-label={label} onClick={event => {
        event.stopPropagation()
        onOpen()
      }}>{content}</button>}
    <span className="cell-sub">{student?.studentId}</span>
  </td>
}
