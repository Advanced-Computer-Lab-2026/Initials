import { Link, useLocation, useNavigate } from 'react-router-dom'
import { detailsUrl, formatDate } from './studentFormat.js'

const COLUMN_COUNT = 12

// Clicking a row (or the name link) opens the student's details page.
function StudentTable({ students, emptyMessage }) {
  const location = useLocation()
  const navigate = useNavigate()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const returnState = { returnTo: location.pathname + location.search }
  return (
    <div className="sw-table-wrap">
      <table className="sw-table">
        <thead>
          <tr>
            <th>Full name</th>
            <th>GUC email</th>
            <th>Student ID</th>
            <th>Type</th>
            <th>Major</th>
            <th>Semester</th>
            <th>Academic standing</th>
            <th>Account status</th>
            <th>Advisor</th>
            <th>Workflow status</th>
            <th>Blocking step</th>
            <th>Last update</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => (
            <tr key={s.id} className="sw-row-link" onClick={() => navigate(detailsUrl(s.id, base), { state: returnState })}>
              <td>
                <Link to={detailsUrl(s.id, base)} state={returnState} onClick={(e) => e.stopPropagation()}>{s.fullName}</Link>
              </td>
              <td>{s.gucEmail}</td>
              <td>{s.studentId}</td>
              <td>{s.studentType}</td>
              <td>{s.major}</td>
              <td>{s.currentSemester}</td>
              <td>{s.academicStanding ?? '—'}</td>
              <td>{s.accountStatus ?? '—'}</td>
              <td>{s.advisor?.name ?? '—'}</td>
              <td>
                <span className="sw-status">{s.workflowStatus ?? 'No schedule yet'}</span>
              </td>
              <td>{s.blockingStep ?? '—'}</td>
              <td>{formatDate(s.lastUpdatedAt)}</td>
            </tr>
          ))}
          {students.length === 0 && (
            <tr>
              <td colSpan={COLUMN_COUNT} className="sw-empty">{emptyMessage}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export default StudentTable
