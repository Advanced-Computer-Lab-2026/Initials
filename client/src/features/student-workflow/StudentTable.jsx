import { Link, useLocation } from 'react-router-dom'
import PaginatedList from '../../components/PaginatedList'
import { Badge } from '../../components/ui'
import { detailsUrl, formatDate } from './studentFormat.js'
import './StudentCards.css'

function StudentTable({ students, paginate = true }) {
  const location = useLocation()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const returnState = { returnTo: location.pathname + location.search }

  const cards = students.map(student => (
    <article className="student-record" key={student.id} aria-label={student.fullName}>
      <header className="student-record__header">
        <div className="student-record__identity">
          <h2 className="student-record__name">
            <Link className="student-record__link" to={detailsUrl(student.id, base)} state={returnState}>{student.fullName}</Link>
            {String(student.accountStatus ?? '').toLowerCase() === 'inactive' && <Badge tone="danger">Deactivated</Badge>}
          </h2>
          <p className="student-record__email">{student.gucEmail}</p>
        </div>
        <dl className="student-record__academic">
        <div><dt>Student ID</dt><dd>{student.studentId}</dd></div>
        <div><dt>Student type</dt><dd>{student.studentType}</dd></div>
        <div><dt>Major</dt><dd>{student.major}</dd></div>
        <div><dt>Current semester</dt><dd>{student.currentSemester}</dd></div>
        <div><dt>Academic standing</dt><dd>{student.academicStanding ?? 'Not set'}</dd></div>
        </dl>
        <div className="student-record__status">
          <span>Schedule status</span>
          <Badge plain>{student.workflowStatus ?? 'No schedule yet'}</Badge>
        </div>
      </header>

      <dl className="student-record__workflow">
        <div><dt>Assigned advisor</dt><dd>{student.advisor?.name ?? (student.studentType === 'Normal' ? 'Not applicable' : 'Not assigned')}</dd></div>
        <div><dt>Waiting on</dt><dd>{student.blockingStep ?? 'No blocking step'}</dd></div>
        <div><dt>Last updated</dt><dd>{formatDate(student.lastUpdatedAt)}</dd></div>
      </dl>
    </article>
  ))

  return paginate
    ? <PaginatedList noun="students" defaultPageSize={5} pageSizes={[5, 10, 20]}>{cards}</PaginatedList>
    : <div className="student-records">{cards}</div>
}

export default StudentTable
