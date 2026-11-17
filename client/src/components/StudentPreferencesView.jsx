import { useEffect, useState } from 'react'
import { getStudentPreferences } from '../api/preferences'
import { Badge, EmptyState, ErrorNotice, Loading, Notice } from './ui'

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

// The values of one category as a list of short strings.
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

// Read-only view of the scheduling preferences one student submitted, for advisors and coordinators.
export default function StudentPreferencesView({ studentId, compact = false }) {
  // The answer is stored together with the student it belongs to, so the
  // component knows it is still loading whenever studentId has changed.
  const [result, setResult] = useState({ studentId: null, preferences: null, error: null })

  useEffect(() => {
    let ignore = false

    getStudentPreferences(studentId)
      .then((data) => { if (!ignore) setResult({ studentId, preferences: data.preferences, error: null }) })
      .catch((err) => { if (!ignore) setResult({ studentId, preferences: null, error: describeError(err) }) })

    // If the id changes or the component closes, ignore the late answer.
    return () => { ignore = true }
  }, [studentId])

  if (result.studentId !== studentId) return <Loading label="Loading preferences…" />
  if (result.error) return <ErrorNotice error={result.error} title="The preferences could not be loaded" />

  const { preferences } = result
  if (!preferences) {
    if (compact) return <p className="field-hint">No preferences submitted. You can still create a draft.</p>
    return <EmptyState title="No preferences submitted">You can create and edit this student's draft without preferences.</EmptyState>
  }

  // Use the student's own priority order, then any category they left out.
  const savedOrder = (preferences.priorityOrder || []).filter((key) => PRIORITY_KEYS.includes(key))
  const order = [...new Set(savedOrder), ...PRIORITY_KEYS.filter((key) => !savedOrder.includes(key))]

  if (compact) {
    const filled = order.filter(key => valuesFor(key, preferences).length > 0)
    return <div className="compact-preferences">
      <p className="field-hint">{preferences.updatedAt ? `Updated ${dateFormat.format(new Date(preferences.updatedAt))}` : 'Update time unavailable'}{savedOrder.length > 0 ? ' - ranked by the student' : ''}</p>
      <dl>{filled.map(key => <div key={key}><dt>{savedOrder.includes(key) ? `${savedOrder.indexOf(key) + 1}. ` : ''}{PRIORITY_LABELS[key]}</dt><dd>{valuesFor(key, preferences).join(', ')}</dd></div>)}</dl>
      {!filled.length && <p className="field-hint">No specific scheduling requests.</p>}
      {preferences.note && <p className="preference-note"><strong>Student note:</strong> {preferences.note}</p>}
    </div>
  }

  return (
    <div className="stack">
      <Notice>These are requests, not rules. Meet them where you can while following the academic and scheduling rules.</Notice>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h3>Submitted preferences</h3>
            <p>{preferences.updatedAt ? `Last updated ${dateFormat.format(new Date(preferences.updatedAt))}` : 'Update time not recorded'}{savedOrder.length > 0 ? '. Listed in the student’s order of priority.' : '. The student did not rank them.'}</p>
          </div>
        </div>
        <div className="panel-body">
          <dl className="detail-grid">
            {order.map((key, index) => {
              const values = valuesFor(key, preferences)
              return (
                <div key={key}>
                  <dt>{savedOrder.length > 0 && `${index + 1}. `}{PRIORITY_LABELS[key]}</dt>
                  <dd>
                    {values.length === 0 ? <span className="muted">None</span> : (
                      <ul className="tag-list" style={{ marginTop: 6 }}>{values.map((value, i) => <li key={i}><Badge plain>{value}</Badge></li>)}</ul>
                    )}
                  </dd>
                </div>
              )
            })}
          </dl>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><h3>Note from the student</h3></div>
        <div className="panel-body">
          {preferences.note ? <p style={{ margin: 0, whiteSpace: 'pre-wrap', maxWidth: '70ch' }}>{preferences.note}</p> : <p className="muted" style={{ margin: 0 }}>No note.</p>}
        </div>
      </section>
    </div>
  )
}
