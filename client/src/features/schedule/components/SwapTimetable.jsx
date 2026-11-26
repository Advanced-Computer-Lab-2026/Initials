import { useState } from 'react'
import Icon from '../../../components/Icon'
import WeeklySchedule from './WeeklySchedule'
import { sortSessions, TYPE_LABEL, typeKey, WEEK_DAYS } from '../utils/time'

export default function SwapTimetable({ sessions = [], daysOff = [] }) {
  const [view, setView] = useState('agenda')
  const days = WEEK_DAYS.filter(day => sessions.some(session => session.day === day))
  return <div className="swap-timetable">
    <div className="swap-timetable-toolbar">
      <div className="swap-session-legend" aria-label="Session types">
        {['lecture', 'tutorial', 'lab'].map(type => <span key={type} className={`swap-type-${type}`}><i aria-hidden="true" />{TYPE_LABEL[type]}</span>)}
      </div>
      <div className="swap-view-switch" role="group" aria-label="Schedule view">
        <button type="button" aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}><Icon name="records" />Agenda</button>
        <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}><Icon name="calendar" />Week</button>
      </div>
    </div>
    {view === 'week' ? <WeeklySchedule sessions={sessions} compactEmptyDays showLegend={false} /> :
      <div className="swap-agenda" key="agenda">
        {days.map(day => <section key={day} className="swap-agenda-day" aria-label={`${day} sessions`}>
          <h4>{day}<span>{sessions.filter(session => session.day === day).length} sessions</span></h4>
          <ol>{sortSessions(sessions.filter(session => session.day === day)).map(session => <li key={session.id} className={`swap-session swap-type-${typeKey(session.type)}`}>
            <div><span className="swap-session-type">{TYPE_LABEL[typeKey(session.type)] || session.type}</span><time>{session.startTime}–{session.endTime}</time></div>
            <strong>{session.courseCode}</strong>
            {session.courseName && <p>{session.courseName}</p>}
            <span className="swap-session-room">{session.room}</span>
          </li>)}</ol>
        </section>)}
        {!days.length && <p className="swap-muted">No sessions available.</p>}
      </div>}
    {daysOff.length > 0 && <p className="swap-days-off"><Icon name="sun" /><strong>Days off</strong> {daysOff.join(', ')}</p>}
  </div>
}
