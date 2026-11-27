import { Badge } from '../../components/ui'


const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function formatDate(value, withTime = false) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return (withTime ? dateTimeFormat : dateFormat).format(date)
}

const STATUS_TONES = {
  Pending: 'warning', Submitted: 'warning',
  Approved: 'success', Accepted: 'success',
  Rejected: 'danger',
  Draft: 'neutral',
}

export function StatusBadge({ status }) {
  return <Badge tone={STATUS_TONES[status] || 'neutral'}>{status}</Badge>
}

export const termLabel = (term) => (term ? `${term.season} ${term.academicYear}` : 'Unknown term')

export const courseCode = (course) => course?.courseCode || course?.code || ''

export function CourseCell({ course }) {
  return <td><span className="cell-title">{courseCode(course) || '—'}</span><span className="cell-sub">{course?.name}</span></td>
}

export function PersonCell({ person, sub }) {
  if (!person) return <td><span className="muted">—</span></td>
  return <td><span className="cell-title">{person.fullName || person.email}</span><span className="cell-sub">{sub ?? person.email}</span></td>
}

export const errorText = (error) => error?.response?.data?.message || error?.message || 'Check your connection and try again.'

export const errorList = (error) => {
  const data = error?.response?.data
  return Array.isArray(data?.errors) && data.errors.length ? data.errors : [errorText(error)]
}

export function PlanTerms({ terms, exitExam }) {
  if (!terms?.length && !exitExam?.course) return <p className="muted">No courses are assigned to any term.</p>
  return (
    <div className="stack">
      {(terms || []).map((entry, index) => {
        const hours = (entry.courses || []).reduce((sum, course) => sum + (course?.creditHours || 0), 0)
        return (
          <section className="panel" key={entry._id || index}>
            <div className="panel-header">
              <h2>{termLabel(entry.term)}</h2>
              {hours > 0 && <span className="muted">{hours} credit hours</span>}
            </div>
            {entry.courses?.length ? (
              <ul className="link-list">
                {entry.courses.map((course) => (
                  <li key={course._id} className="panel-body" style={{ paddingTop: 10, paddingBottom: 10 }}>
                    <strong>{courseCode(course)}</strong> {course.name}
                    {course.creditHours ? <span className="muted"> · {course.creditHours} credit hours</span> : null}
                  </li>
                ))}
              </ul>
            ) : <div className="panel-body"><p className="muted">No courses in this term.</p></div>}
          </section>
        )
      })}
      {exitExam?.course && <section className="panel"><div className="panel-header"><h2>Approved exit exam</h2><StatusBadge status="Approved" /></div><div className="panel-body"><strong>{courseCode(exitExam.course)}</strong> {exitExam.course.name}<p className="muted" style={{ margin: '6px 0 0' }}>This course is covered by an exit exam instead of a planned term.</p></div></section>}
    </div>
  )
}
