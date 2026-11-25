import { useEffect, useState } from 'react'
import { getStudentPreferences } from '../api/preferences'
import { EmptyState, ErrorNotice, Loading } from './ui'
import './StudentPreferencesView.css'

const PRIORITY_LABELS = {
  preferredDays: 'Preferred days',
  avoidedDays: 'Days to avoid',
  preferredTimeRanges: 'Preferred times',
  avoidedTimeRanges: 'Times to avoid',
  preferredGroups: 'Preferred groups',
  daysOff: 'Days off',
}
const PRIORITY_KEYS = Object.keys(PRIORITY_LABELS)
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function valuesFor(key, preferences) {
  const value = preferences[key] || []
  if (key === 'preferredTimeRanges' || key === 'avoidedTimeRanges') {
    return value.map((range) => `${range.from} – ${range.to}`)
  }
  return value
}

function describeError(err) {
  if (!err.response) return 'Could not reach the server. Check that the backend is running and try again.'
  return err.response.data?.message || 'Try again in a moment.'
}

export default function StudentPreferencesView({ studentId, compact = false }) {
  const [result, setResult] = useState({ studentId: null, preferences: null, error: null })

  useEffect(() => {
    let ignore = false

    getStudentPreferences(studentId)
      .then((data) => { if (!ignore) setResult({ studentId, preferences: data.preferences, error: null }) })
      .catch((err) => { if (!ignore) setResult({ studentId, preferences: null, error: describeError(err) }) })

    return () => { ignore = true }
  }, [studentId])

  if (result.studentId !== studentId) return <Loading label="Loading preferences…" />
  if (result.error) return <ErrorNotice error={result.error} title="The preferences could not be loaded" />

  const { preferences } = result
  if (!preferences) {
    if (compact) return <p className="field-hint">No preferences submitted.</p>
    return <EmptyState title="No preferences submitted">You can create and edit this student's draft without preferences.</EmptyState>
  }

  const savedOrder = (preferences.priorityOrder || []).filter((key) => PRIORITY_KEYS.includes(key))
  const order = [...new Set(savedOrder), ...PRIORITY_KEYS.filter((key) => !savedOrder.includes(key))]

  if (compact) {
    const filled = order.filter(key => valuesFor(key, preferences).length > 0)
    return <div className="compact-preferences">
      <dl>{filled.map(key => <div key={key}><dt>{savedOrder.includes(key) && <span className="preference-priority" aria-label={`Priority ${savedOrder.indexOf(key) + 1}`}>{savedOrder.indexOf(key) + 1}</span>}{PRIORITY_LABELS[key]}</dt><dd><ul className="preference-values">{valuesFor(key, preferences).map((value, index) => <li key={index}>{value}</li>)}</ul></dd></div>)}</dl>
      {!filled.length && !preferences.note && <p className="field-hint">No specific scheduling requests.</p>}
      {preferences.note && <p className="preference-note"><span>Student note</span>{preferences.note}</p>}
      {preferences.updatedAt && <p className="preference-updated">Updated {dateFormat.format(new Date(preferences.updatedAt))}</p>}
    </div>
  }

  return <section className="panel preferences-sheet" aria-label="Submitted scheduling preferences">
    <header className="preferences-toolbar"><div><h3>Submitted preferences</h3><p>{savedOrder.length ? "In the student's order of priority" : 'No priority order submitted'}</p></div>
      {preferences.updatedAt && <time dateTime={preferences.updatedAt}>Updated {dateFormat.format(new Date(preferences.updatedAt))}</time>}
    </header>
    <dl className="preferences-grid">{order.map(key => <div key={key}>
      <dt>{savedOrder.includes(key) && <span className="preference-priority" aria-label={`Priority ${savedOrder.indexOf(key) + 1}`}>{savedOrder.indexOf(key) + 1}</span>}{PRIORITY_LABELS[key]}</dt>
      <dd>{valuesFor(key, preferences).length ? <ul className="preference-values">{valuesFor(key, preferences).map((value, index) => <li key={index}>{value}</li>)}</ul> : <span className="muted">Not specified</span>}</dd>
    </div>)}</dl>
    <div className="preferences-note"><span>Student note</span><p>{preferences.note || 'No note submitted.'}</p></div>
    <footer className="preferences-footnote">Preferences are optional. Academic rules and required courses take priority.</footer>
  </section>
}
