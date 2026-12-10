import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import api from '../../api/axios'
import { Badge, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { courseLabel, dateTimeLabel } from './cairoFormat'
import EvaluationsIllustration from './EvaluationsIllustration'
import './Evaluations.css'

// Puts evaluations under their course (CSEN 790, CSEN 791, …), keeping each course's order.
function groupByCourse(events) {
  const groups = new Map()
  for (const event of events) {
    const code = courseLabel(event)
    if (!groups.has(code)) groups.set(code, { code, name: event.courseOffering?.course?.name, events: [] })
    groups.get(code).events.push(event)
  }
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code))
}

export default function EvaluationsPage() {
  const { user } = useAuth()
  const isTa = user.role === 'ta'
  const isInstructor = user.role === 'dr'
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)

  const load = () => api.get('/course-projects/evaluations', { feedback: false })
    .then(({ data }) => {
      setEvents(data.projects)
      setError(null)
    }).catch(setError)
  useEffect(() => { load() }, [])

  return (
    <div className="page evaluations-page">
      <PageHeader title="Project evaluations"
        description={isInstructor ? 'Review team assignments and the slots published by your TAs.'
          : isTa ? 'Open a course project to view your assigned teams and evaluation slots.' : undefined} />

      {error ? <ErrorNotice error={error} title="Evaluations could not be loaded" onRetry={load} />
        : !events ? <Loading label="Loading evaluations…" />
        : events.length === 0 ? (
          <div className="state state-boxed eval-empty">
            <EvaluationsIllustration />
            <strong>No project evaluations yet</strong>
            <p>{isTa ? 'A course project appears here once its instructor sets an evaluation period.'
              : isInstructor ? 'Set an evaluation period for a course project in My courses.'
                : 'Project evaluations appear here once your instructor sets an evaluation period.'}</p>
            {isInstructor && <Link to="/teaching" className="btn btn-primary">My courses</Link>}
          </div>
        ) : (
          <div className="eval-courses">
            {groupByCourse(events).map((group) => (
              <details key={group.code} className="eval-course" open>
                <summary>
                  <Icon name="chevron-right" className="eval-course-chevron" />
                  <span className="eval-course-code">{group.code}</span>
                  {group.name && <span className="eval-course-name">{group.name}</span>}
                  <span className="eval-course-count">{group.events.length} {group.events.length === 1 ? 'evaluation' : 'evaluations'}</span>
                </summary>
                <ul className="eval-rows">
                  {group.events.map((event) => {
                    const term = event.courseOffering?.term
                    const url = `/evaluations/project/${event._id}`
                    return (
                      <li key={url}>
                        <Link to={url} className="eval-row">
                          <span className="eval-row-main">
                            <strong>{event.title}</strong>
                            {term && <span className="eval-row-meta">{term.season} {term.academicYear}</span>}
                            <span className="eval-row-meta"><Icon name="clock" />Evaluation starts {dateTimeLabel(event.evaluationStart)}</span>
                          </span>
                          {isInstructor && <Badge tone="neutral">Evaluation overview</Badge>}
                          <Icon name="chevron-right" className="eval-row-arrow" />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </details>
            ))}
          </div>
        )}
    </div>
  )
}
