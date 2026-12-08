import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
  if (!isOpen(event)) return { tone: 'neutral', text: 'Registration closed' }
  if (team) return { tone: 'warning', text: team.isLeader ? 'Team registered · choose a time' : 'Team registered · waiting for your leader to book' }
  return { tone: 'warning', text: 'Register your team' }
}

export default function EvaluationsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const staff = user.role === 'ta' || user.role === 'dr'
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)

  const load = () => listEvaluations().then((d) => { setEvents(d.events || []); setError(null) }).catch(setError)
  useEffect(() => { load() }, [])

  return (
    <div className="page evaluations-page">
      <PageHeader title="Evaluations"
        description={staff ? 'Open evaluation slots for your courses and follow which teams have booked.' : 'Register your team and book a time when everyone is free.'}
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
        ) : staff ? (
          <section className="panel">
            <div className="table-wrap is-flush">
              <table className="data-table">
                <thead><tr><th>Course</th><th>Evaluation</th><th>Registration deadline</th><th>Status</th></tr></thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event._id} className="is-clickable" tabIndex={0} onClick={() => navigate(`/evaluations/${event._id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/evaluations/${event._id}`) }}>
                      <td><span className="cell-title">{courseLabel(event)}</span><span className="cell-sub">{event.courseOffering?.course?.name}</span></td>
                      <td><span className="cell-title">{event.title}</span><span className="cell-sub">{event.slotMinutes}-minute slots · teams of {event.minTeamSize}–{event.maxTeamSize}</span></td>
                      <td className="nowrap">{dateTimeLabel(event.registrationDeadline)}</td>
                      <td><Badge tone={isOpen(event) ? 'success' : 'neutral'}>{isOpen(event) ? 'Open' : 'Closed'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <ul className="eval-cards">
            {events.map((event) => {
              const state = studentState(event)
              return (
                <li key={event._id}>
                  <Link to={`/evaluations/${event._id}`} className="eval-card">
                    <span className="eval-card-course">{courseLabel(event)}</span>
                    <strong>{event.title}</strong>
                    <span className="eval-card-meta"><Icon name="clock" />{isOpen(event) ? 'Book before' : 'Closed'} {dateTimeLabel(event.registrationDeadline)}</span>
                    <Badge tone={state.tone}>{state.text}</Badge>
                    <Icon name="chevron-right" className="eval-card-arrow" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
    </div>
  )
}
