import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { Badge, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { courseLabel, dateTimeLabel, rangeLabel, shortDayLabel } from './cairoFormat'
import { listEvaluations } from './evaluationApi'
import EvaluationsIllustration from './EvaluationsIllustration'
import './Evaluations.css'

const isOpen = (event) => event.status === 'Open' && new Date(event.registrationDeadline) > new Date()

// What a student still has to do for this evaluation.
function studentState(event) {
  const team = event.myTeam
  if (team?.slot) return { tone: 'success', text: `Booked · ${shortDayLabel(team.slot.start)} ${rangeLabel(team.slot.start, team.slot.end)} · ${team.slot.room}` }
  if (!isOpen(event)) return { tone: 'danger', text: 'Registration closed' }
  if (team) return { tone: 'warning', text: team.isLeader ? 'Book a slot' : 'Waiting for your leader to book' }
  return { tone: 'warning', text: 'Register your team and book a slot' }
}

// Staff only need to know whether teams can still register.
const staffState = (event) => (isOpen(event) ? { tone: 'success', text: 'Open' } : { tone: 'danger', text: 'Closed' })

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
  const staff = user.role === 'ta' || user.role === 'dr'
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)

  const load = () => listEvaluations().then((d) => { setEvents(d.events || []); setError(null) }).catch(setError)
  useEffect(() => { load() }, [])

  return (
    <div className="page evaluations-page">
      <PageHeader title="Evaluations"
        description={staff ? 'Open evaluation slots for your courses and follow which teams have booked.' : undefined}
        // The header button only shows once there is a list; an empty page has the button in its empty state.
        actions={staff && events?.length > 0 && <Link to="/evaluations/new" className="btn btn-primary"><Icon name="plus" />New evaluation</Link>} />

      {error ? <ErrorNotice error={error} title="Evaluations could not be loaded" onRetry={load} />
        : !events ? <Loading label="Loading evaluations…" />
        : events.length === 0 ? (
          <div className="state state-boxed eval-empty">
            <EvaluationsIllustration />
            <strong>{staff ? 'No evaluations yet' : 'Nothing to book yet'}</strong>
            <p>{staff ? 'Create an evaluation to open time slots. Teams then book a time when every member is free.' : 'When course staff open an evaluation for one of your courses, it appears here and you get a notification.'}</p>
            {staff && <Link to="/evaluations/new" className="btn btn-primary"><Icon name="plus" />New evaluation</Link>}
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
                    const state = staff ? staffState(event) : studentState(event)
                    return (
                      <li key={event._id}>
                        <Link to={`/evaluations/${event._id}`} className="eval-row">
                          <span className="eval-row-main">
                            <strong>{event.title}</strong>
                            {staff && (
                              <span className="eval-row-meta"><Icon name="clock" />{event.slotMinutes}-minute slots · teams of {event.minTeamSize}–{event.maxTeamSize} · {isOpen(event) ? 'Closes' : 'Closed'} {dateTimeLabel(event.registrationDeadline)}</span>
                            )}
                            {!staff && !event.myTeam?.slot && (
                              <span className="eval-row-meta"><Icon name="clock" />{isOpen(event) ? 'Book before' : 'Closed'} {dateTimeLabel(event.registrationDeadline)}</span>
                            )}
                          </span>
                          <Badge tone={state.tone}>{state.text}</Badge>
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
