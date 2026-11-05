import { useLocation, useNavigate } from 'react-router-dom'
import DataTable from '../../components/DataTable'
import { Badge } from '../../components/ui'
import { detailsUrl, formatDate } from './studentFormat.js'

const inactive = (student) => String(student.accountStatus ?? '').toLowerCase() === 'inactive'

// One row per student. Selecting a row opens that student's page, and the page remembers where to come back to.
function StudentTable({ students }) {
  const location = useLocation()
  const navigate = useNavigate()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const returnState = { returnTo: location.pathname + location.search }
  const open = (student) => navigate(detailsUrl(student.id, base), { state: returnState })

  return (
    <DataTable>
      <thead>
        <tr>
          <th scope="col">Student</th>
          <th scope="col">Student ID</th>
          <th scope="col">Major</th>
          <th scope="col">Standing</th>
          <th scope="col">Advisor</th>
          <th scope="col">Schedule status</th>
          <th scope="col">Waiting on</th>
          <th scope="col">Updated</th>
        </tr>
      </thead>
      <tbody>
        {students.map((student) => (
          <tr
            key={student.id}
            className="is-clickable"
            tabIndex={0}
            aria-label={`Open ${student.fullName}`}
            onClick={() => open(student)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                open(student)
              }
            }}
          >
            <td>
              <span className="cell-title">{student.fullName}{inactive(student) && <> <Badge tone="danger">Deactivated</Badge></>}</span>
              <span className="cell-sub">{student.gucEmail}</span>
            </td>
            <td className="nowrap"><span className="cell-title">{student.studentId}</span><span className="cell-sub">{student.studentType}</span></td>
            <td className="nowrap"><span className="cell-title">{student.major}</span><span className="cell-sub">Semester {student.currentSemester}</span></td>
            <td className="nowrap">{student.academicStanding ?? '—'}</td>
            <td className="nowrap">{student.advisor?.name ?? '—'}</td>
            <td><Badge plain>{student.workflowStatus ?? 'No schedule yet'}</Badge></td>
            <td>{student.blockingStep ?? '—'}</td>
            <td className="nowrap">{formatDate(student.lastUpdatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  )
}

export default StudentTable
