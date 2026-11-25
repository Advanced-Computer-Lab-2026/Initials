import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { byTime, todayName, typeOf } from './data'

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function CountUp({ value }) {
  const ref = useRef(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    if (prefersReducedMotion() || value === 0) {
      node.textContent = String(value)
      return undefined
    }
    const duration = 700
    const start = performance.now()
    let frame = 0
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 4)
      node.textContent = String(Math.round(value * eased))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])

  return <span ref={ref} className="count">0</span>
}

export function DashPanel({ title, note, action, index = 0, className = '', children }) {
  return (
    <section className={'panel dash-panel ' + className} style={{ '--i': index }} aria-label={title}>
      <header className="dash-panel-header">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export function SkeletonRows({ rows = 3 }) {
  return (
    <ul className="dash-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => <li key={index} style={{ '--i': index }} />)}
    </ul>
  )
}

export function WidgetError({ onRetry, text = 'This part of your home page could not be loaded.' }) {
  return (
    <div className="dash-error" role="alert">
      <Icon name="alert" />
      <span>{text}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>Try again</button>
    </div>
  )
}

export function Loadable({ result, rows, children }) {
  if (result.status === 'loading') return <div role="status"><span className="sr-only">Loading section…</span><SkeletonRows rows={rows} /></div>
  if (result.status === 'error') return <WidgetError onRetry={result.retry} />
  return children(result.data)
}

export function QueueList({ items }) {
  return (
    <ul className="queue-list">
      {items.map((item, index) => {
        const waiting = item.count > 0
        return (
          <li key={item.to} style={{ '--i': index }}>
            <Link to={item.to} className={'queue-row' + (waiting ? ' is-waiting' : '')}>
              <span className="queue-icon"><Icon name={item.icon} /></span>
              <span className="queue-text">
                <strong>{item.label}</strong>
                <span>{item.failed ? 'Could not count these right now.' : waiting ? item.waitingText : item.clearText}</span>
              </span>
              <span className="queue-count" aria-label={item.failed ? 'Unknown' : `${item.count} waiting`}>
                {item.failed ? '–' : <CountUp value={item.count} />}
              </span>
              <Icon name="chevron-right" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function ShortcutList({ items }) {
  return (
    <ul className="shortcut-list">
      {items.map((item) => (
        <li key={item.path}>
          <Link to={item.path} className="shortcut">
            <Icon name={item.icon} />
            <strong>{item.name}</strong>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function Empty({ icon = 'check', title, children, action }) {
  return (
    <div className="dash-empty">
      <span className="dash-empty-icon"><Icon name={icon} /></span>
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
        {action}
      </div>
    </div>
  )
}

const STUDY_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']
const SHORT_DAY = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' }
const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' }

export function WeekStrip({ sessions, to }) {
  const today = todayName()
  return (
    <ol className="week-strip">
      {STUDY_DAYS.map((day, index) => {
        const daySessions = sessions.filter((session) => session.day === day).sort(byTime)
        return (
          <li key={day} className={'week-day' + (day === today ? ' is-today' : '')} style={{ '--i': index }}>
            <Link to={to} className="week-day-link" aria-label={`${day}: ${daySessions.length ? `${daySessions.length} sessions` : 'no classes'}`}>
              <span className="week-day-name">{SHORT_DAY[day]}{day === today && <em>Today</em>}</span>
              {daySessions.length === 0
                ? <span className="week-day-off">Free</span>
                : daySessions.map((session) => (
                  <span key={session.id ?? `${session.courseCode}-${session.startTime}`} className={'week-chip is-' + typeOf(session)}>
                    <b>{session.startTime}</b>
                    {session.courseCode}
                  </span>
                ))}
            </Link>
          </li>
        )
      })}
    </ol>
  )
}

export function Agenda({ sessions, emptyText }) {
  if (sessions.length === 0) return <Empty icon="calendar" title="No classes today">{emptyText}</Empty>
  return (
    <ol className="agenda">
      {sessions.map((session, index) => (
        <li key={session.id ?? index} className={'agenda-item is-' + typeOf(session)} style={{ '--i': index }}>
          <span className="agenda-time">{session.startTime}<small>{session.endTime}</small></span>
          <span className="agenda-body">
            <strong>{session.courseCode}{session.courseName ? ` · ${session.courseName}` : ''}</strong>
            <span>{TYPE_LABEL[typeOf(session)]}{session.room ? ` · ${session.room}` : ''}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
