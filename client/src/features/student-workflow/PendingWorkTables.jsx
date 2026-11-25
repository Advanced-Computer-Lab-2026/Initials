import { useLocation, useNavigate } from 'react-router-dom'
import DataTable from '../../components/DataTable'
import { Badge } from '../../components/ui'
import { detailsUrl, formatDate } from './studentFormat.js'

function useOpenStudent() {
  const location = useLocation()
  const navigate = useNavigate()
  const returnState = { returnTo: location.pathname + location.search }
  return (id) => navigate(detailsUrl(id), { state: returnState })
}

// Selecting a row, or pressing Enter or Space on it, opens that student's page.
function rowProps(label, open) {
  return {
    className: 'is-clickable',
    tabIndex: 0,
    'aria-label': label,
    onClick: open,
    onKeyDown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        open()
      }
    },
  }
}

export function PendingStudentsTable({ students, header }) {
  const openStudent = useOpenStudent()
  return (
    <DataTable headerContent={header} layout="list" defaultPageSize={5} pageSizes={[5, 10, 20]}>
      <thead>
        <tr>
          <th scope="col">Student</th>
          <th scope="col">Type</th>
          <th scope="col">Advisor</th>
          <th scope="col">Schedule status</th>
          <th scope="col">Waiting on</th>
          <th scope="col">Requests awaiting action</th>
          <th scope="col">Updated</th>
        </tr>
      </thead>
      <tbody>
        {students.map((student) => (
          <tr key={student.id} {...rowProps(`Open ${student.fullName}`, () => openStudent(student.id))}>
            <td><span className="cell-title">{student.fullName}</span><span className="cell-sub">{student.studentId}</span></td>
            <td className="nowrap">{student.studentType}</td>
            <td className="nowrap">{student.advisor?.name ?? '—'}</td>
            <td><Badge tone={student.blockingStep ? 'warning' : 'success'}>{student.workflowStatus ?? 'No schedule yet'}</Badge></td>
            <td>{student.blockingStep ?? '—'}</td>
            <td className="nowrap">{student.pendingRequestCount > 0 ? student.pendingRequestCount : '—'}</td>
            <td className="nowrap">{formatDate(student.lastUpdatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  )
}

export function PendingRequestsTable({ requests, header }) {
  const openStudent = useOpenStudent()
  return (
    <DataTable headerContent={header} layout="list" defaultPageSize={5} pageSizes={[5, 10, 20]}>
      <thead>
        <tr>
          <th scope="col">Student</th>
          <th scope="col">Type</th>
          <th scope="col">Advisor</th>
          <th scope="col">Request</th>
          <th scope="col">Waiting on</th>
          <th scope="col">Submitted</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((request) => (
          <tr key={`${request.requestType}-${request.id}`} {...rowProps(`Open ${request.student.fullName}`, () => openStudent(request.student.id))}>
            <td><span className="cell-title">{request.student.fullName}</span><span className="cell-sub">{request.student.studentId}</span></td>
            <td className="nowrap">{request.student.studentType}</td>
            <td className="nowrap">{request.student.advisor?.name ?? '—'}</td>
            <td><span className="cell-title">{request.requestType}</span>{request.summary && <span className="cell-sub">{request.summary}</span>}</td>
            <td>{request.student.blockingStep ?? '—'}</td>
            <td className="nowrap">{formatDate(request.submittedAt)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  )
}
