import { useEffect, useState } from 'react'
import { getMyPreferences, saveMyPreferences } from '../api/preferences'
import Icon from '../components/Icon'
import { ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'

const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

const PRIORITY_LABELS = {
  preferredDays: 'Preferred days',
  avoidedDays: 'Days to avoid',
  preferredTimeRanges: 'Preferred times',
  avoidedTimeRanges: 'Times to avoid',
  preferredGroups: 'Preferred groups',
  daysOff: 'Days off',
}
const PRIORITY_KEYS = Object.keys(PRIORITY_LABELS)

const NOTE_MAX = 500

function emptyForm() {
  return {
    preferredDays: [],
    avoidedDays: [],
    daysOff: [],
    preferredTimeRanges: [],
    avoidedTimeRanges: [],
    groupsText: '',
    note: '',
    priorityOrder: [...PRIORITY_KEYS],
  }
}

// Turns what the server saved into the shape the form works with.
function formFromServer(saved) {
  if (!saved) return emptyForm()

  // Keep the saved order, then add any category that is missing so the list always shows all six.
  const savedOrder = (saved.priorityOrder || []).filter((key) => PRIORITY_KEYS.includes(key))
  const priorityOrder = [...new Set(savedOrder), ...PRIORITY_KEYS.filter((key) => !savedOrder.includes(key))]
  const toRanges = (ranges) => (ranges || []).map(({ from, to }) => ({ from, to }))

  return {
    preferredDays: saved.preferredDays || [],
    avoidedDays: saved.avoidedDays || [],
    daysOff: saved.daysOff || [],
    preferredTimeRanges: toRanges(saved.preferredTimeRanges),
    avoidedTimeRanges: toRanges(saved.avoidedTimeRanges),
    groupsText: (saved.preferredGroups || []).join(', '),
    note: saved.note || '',
    priorityOrder,
  }
}

// Always sends every field, with [] for empty lists, so cleared fields are really cleared on the server.
function formToPayload(form) {
  return {
    preferredDays: form.preferredDays,
    avoidedDays: form.avoidedDays,
    daysOff: form.daysOff,
    preferredTimeRanges: form.preferredTimeRanges,
    avoidedTimeRanges: form.avoidedTimeRanges,
    preferredGroups: form.groupsText.split(',').map((group) => group.trim()).filter(Boolean),
    note: form.note,
    priorityOrder: form.priorityOrder,
  }
}

// "HH:MM" strings compare correctly as plain text.
function rangeProblem({ from, to }) {
  if (!from || !to) return { text: 'Set both a start and an end time.', isError: false }
  if (from >= to) return { text: 'The end time must be later than the start time.', isError: true }
  return null
}

function describeError(err) {
  if (!err.response) {
    return { headline: 'Could not reach the server. Check that the backend is running and try again.', details: [] }
  }
  const data = err.response.data || {}
  return {
    headline: data.message || 'Your preferences could not be saved. Try again.',
    details: Array.isArray(data.errors) ? data.errors : [],
  }
}

function DaySection({ legend, hint, selected, blockedDays = [], blockedReason, onToggle }) {
  return (
    <fieldset className="form-section">
      <legend>{legend}</legend>
      <p className="field-hint">{hint}</p>
      <div className="choice-grid">
        {WEEKDAYS.map((day) => {
          const blocked = blockedDays.includes(day)
          return (
            <label key={day} className="choice" title={blocked ? blockedReason : undefined}>
              <input type="checkbox" checked={selected.includes(day)} disabled={blocked} onChange={() => onToggle(day)} />
              {day}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function TimeRangeSection({ legend, hint, ranges, onAdd, onRemove, onChange }) {
  return (
    <fieldset className="form-section">
      <legend>{legend}</legend>
      <p className="field-hint">{hint}</p>
      {ranges.map((range, index) => {
        const problem = rangeProblem(range)
        return (
          <div key={index}>
            <div className="range-row">
              <label className="field">
                <span className="field-label">From</span>
                <input type="time" value={range.from} onChange={(event) => onChange(index, 'from', event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">To</span>
                <input type="time" value={range.to} onChange={(event) => onChange(index, 'to', event.target.value)} />
              </label>
              <button type="button" className="btn btn-ghost" onClick={() => onRemove(index)}>Remove</button>
            </div>
            {problem && <p className={problem.isError ? 'field-error' : 'field-hint'} style={{ marginBottom: 12 }}>{problem.text}</p>}
          </div>
        )
      })}
      <button type="button" className="btn btn-secondary btn-sm" onClick={onAdd}><Icon name="plus" />Add a time</button>
    </fieldset>
  )
}

export default function SchedulingPreferences() {
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState(null)
  const [reloadCount, setReloadCount] = useState(0)

  // Fetch the saved preferences when the page opens (and again on "Try again").
  useEffect(() => {
    let ignore = false

    getMyPreferences()
      .then((data) => { if (!ignore) setForm(formFromServer(data.preferences)) })
      .catch((err) => { if (!ignore) setLoadError(describeError(err)) })
      .finally(() => { if (!ignore) setLoading(false) })

    // If the page closes or the effect re-runs, ignore the late answer.
    return () => { ignore = true }
  }, [reloadCount])

  function toggleDay(field, day) {
    setForm((current) => {
      const next = current[field].includes(day) ? current[field].filter((d) => d !== day) : [...current[field], day]
      next.sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b))
      return { ...current, [field]: next }
    })
  }

  function addRange(field) {
    setForm((current) => ({ ...current, [field]: [...current[field], { from: '', to: '' }] }))
  }

  function removeRange(field, index) {
    setForm((current) => ({ ...current, [field]: current[field].filter((_, i) => i !== index) }))
  }

  function changeRange(field, index, key, value) {
    setForm((current) => ({ ...current, [field]: current[field].map((range, i) => i === index ? { ...range, [key]: value } : range) }))
  }

  // Swaps an item with its neighbour (delta is -1 for up, +1 for down).
  function movePriority(index, delta) {
    setForm((current) => {
      const target = index + delta
      if (target < 0 || target >= current.priorityOrder.length) return current
      const next = [...current.priorityOrder]
      ;[next[index], next[target]] = [next[target], next[index]]
      return { ...current, priorityOrder: next }
    })
  }

  const hasRangeProblem = [...form.preferredTimeRanges, ...form.avoidedTimeRanges].some((range) => rangeProblem(range))

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setStatus(null)
    try {
      const data = await saveMyPreferences(formToPayload(form))
      setForm(formFromServer(data.preferences))
      setStatus({ type: 'success', headline: 'Preferences saved. Your advisor can see them now.', details: [] })
    } catch (err) {
      setStatus({ type: 'error', ...describeError(err) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page page-narrow">
      <PageHeader title="Scheduling preferences" description="Tell your advisor what suits you. These are requests, not guarantees: your advisor will meet as many as the timetable allows." />

      {loading ? <Loading label="Loading your preferences…" />
        : loadError ? (
          <ErrorNotice error={loadError.headline} title="Your preferences could not be loaded" onRetry={() => { setLoading(true); setLoadError(null); setReloadCount((count) => count + 1) }} />
        ) : (
          <form className="stack" onSubmit={handleSubmit}>
            <DaySection
              legend="Preferred days"
              hint="Days you would like to have classes."
              selected={form.preferredDays}
              blockedDays={form.avoidedDays}
              blockedReason="You chose this as a day to avoid"
              onToggle={(day) => toggleDay('preferredDays', day)}
            />
            <DaySection
              legend="Days to avoid"
              hint="Days you would rather not have classes. A day can’t be both preferred and avoided."
              selected={form.avoidedDays}
              blockedDays={form.preferredDays}
              blockedReason="You chose this as a preferred day"
              onToggle={(day) => toggleDay('avoidedDays', day)}
            />
            <DaySection
              legend="Days off"
              hint="Days you want completely free."
              selected={form.daysOff}
              onToggle={(day) => toggleDay('daysOff', day)}
            />

            <TimeRangeSection
              legend="Preferred times"
              hint="Times of day that suit you best."
              ranges={form.preferredTimeRanges}
              onAdd={() => addRange('preferredTimeRanges')}
              onRemove={(i) => removeRange('preferredTimeRanges', i)}
              onChange={(i, key, value) => changeRange('preferredTimeRanges', i, key, value)}
            />
            <TimeRangeSection
              legend="Times to avoid"
              hint="Times of day you would rather keep free."
              ranges={form.avoidedTimeRanges}
              onAdd={() => addRange('avoidedTimeRanges')}
              onRemove={(i) => removeRange('avoidedTimeRanges', i)}
              onChange={(i, key, value) => changeRange('avoidedTimeRanges', i, key, value)}
            />

            <fieldset className="form-section">
              <legend>Preferred groups</legend>
              <label htmlFor="groups" className="field-hint" style={{ display: 'block' }}>Separate groups with commas, for example G1, G4, T12.</label>
              <input id="groups" type="text" value={form.groupsText} onChange={(event) => setForm({ ...form, groupsText: event.target.value })} />
            </fieldset>

            <fieldset className="form-section">
              <legend>What matters most</legend>
              <p className="field-hint">Put the most important preference first. Your advisor works down the list when not everything fits.</p>
              <ol className="rank-list">
                {form.priorityOrder.map((key, index) => (
                  <li key={key}>
                    <span className="rank-number">{index + 1}</span>
                    <span className="rank-label">{PRIORITY_LABELS[key]}</span>
                    <button type="button" className="icon-button" aria-label={`Move ${PRIORITY_LABELS[key]} up`} disabled={index === 0} onClick={() => movePriority(index, -1)}>
                      <Icon name="arrow-up" />
                    </button>
                    <button type="button" className="icon-button" aria-label={`Move ${PRIORITY_LABELS[key]} down`} disabled={index === form.priorityOrder.length - 1} onClick={() => movePriority(index, 1)}>
                      <Icon name="arrow-down" />
                    </button>
                  </li>
                ))}
              </ol>
            </fieldset>

            <fieldset className="form-section">
              <legend>Note for your advisor</legend>
              <label htmlFor="note" className="field-hint" style={{ display: 'block' }}>Optional. Anything else that affects your schedule, such as a commute or a job.</label>
              <textarea id="note" rows={4} maxLength={NOTE_MAX} aria-describedby="note-count" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
              <p className="field-hint" id="note-count" style={{ margin: '6px 0 0', textAlign: 'right' }}>{form.note.length} / {NOTE_MAX}</p>
            </fieldset>

            {status && (
              <Notice tone={status.type}>
                <p>{status.headline}</p>
                {status.details.length > 0 && <ul>{status.details.map((detail, i) => <li key={i}>{detail}</li>)}</ul>}
              </Notice>
            )}

            <div className="save-bar">
              {hasRangeProblem && <span className="field-hint">Finish or remove the incomplete times to save.</span>}
              <button type="submit" className="btn btn-primary" disabled={saving || hasRangeProblem}>{saving ? 'Saving…' : 'Save preferences'}</button>
            </div>
          </form>
        )}
    </div>
  )
}
