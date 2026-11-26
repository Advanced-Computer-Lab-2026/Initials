import { useEffect, useId, useRef, useState } from 'react'
import { getMyPreferences, saveMyPreferences } from '../api/preferences'
import Icon from '../components/Icon'
import { ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import './SchedulingPreferences.css'
import { preferenceError } from './preferenceFeedback'

const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const PRIORITY_LABELS = {
  preferredDays: 'Preferred days', avoidedDays: 'Days to avoid', preferredTimeRanges: 'Preferred times',
  avoidedTimeRanges: 'Times to avoid', preferredGroups: 'Preferred groups', daysOff: 'Days off',
}
const PRIORITY_KEYS = Object.keys(PRIORITY_LABELS)
const DAY_CHOICES = [
  { key: 'preferredDays', label: 'Preferred', verb: 'Prefer', icon: 'sun' },
  { key: 'avoidedDays', label: 'Avoid', verb: 'Avoid', icon: 'moon' },
  { key: 'daysOff', label: 'Day off', verb: 'Keep free', icon: 'calendar' },
]
const NOTE_MAX = 500
const savedDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function emptyForm() {
  return { preferredDays: [], avoidedDays: [], daysOff: [], preferredTimeRanges: [], avoidedTimeRanges: [],
    groupsText: '', note: '', priorityOrder: [...PRIORITY_KEYS] }
}
function formFromServer(saved) {
  if (!saved) return emptyForm()
  const order = (saved.priorityOrder || []).filter(key => PRIORITY_KEYS.includes(key))
  return { preferredDays: saved.preferredDays || [], avoidedDays: saved.avoidedDays || [], daysOff: saved.daysOff || [],
    preferredTimeRanges: (saved.preferredTimeRanges || []).map(({ from, to }) => ({ from, to })),
    avoidedTimeRanges: (saved.avoidedTimeRanges || []).map(({ from, to }) => ({ from, to })),
    groupsText: (saved.preferredGroups || []).join(', '), note: saved.note || '',
    priorityOrder: [...new Set(order), ...PRIORITY_KEYS.filter(key => !order.includes(key))] }
}
function payload(form) {
  return { preferredDays: form.preferredDays, avoidedDays: form.avoidedDays, daysOff: form.daysOff,
    preferredTimeRanges: form.preferredTimeRanges, avoidedTimeRanges: form.avoidedTimeRanges,
    preferredGroups: form.groupsText.split(',').map(group => group.trim()).filter(Boolean),
    note: form.note, priorityOrder: form.priorityOrder }
}
function rangeProblem({ from, to }) {
  if (!from || !to) return { text: !from && !to ? 'Choose both times, or remove this range.' : !from ? 'Choose a start time to complete this range.' : 'Choose an end time to complete this range.', isError: false }
  if (from >= to) return { text: 'End time must be later than start time.', isError: true }
  return null
}
function TimeWindows({ title, icon, ranges, onAdd, onRemove, onChange }) {
  const id = useId()
  return <section className="preference-time-section" aria-label={title}>
    <div className="preference-subheading"><h3><Icon name={icon} />{title}</h3><button type="button" className="preference-add" onClick={onAdd}><Icon name="plus" />Add time</button></div>
    {!ranges.length && <p className="preference-time-empty">No time preference added.</p>}
    <div className="preference-time-list">{ranges.map((range, index) => {
      const problem = rangeProblem(range)
      return <div className="preference-time-window" key={index}>
        <div className="preference-time-inputs">
          <label><span>From</span><input type="time" value={range.from} required aria-describedby={problem ? `${id}-${index}` : undefined} onChange={event => onChange(index, 'from', event.target.value)} /></label>
          <span className="preference-time-arrow" aria-hidden="true">→</span>
          <label><span>To</span><input type="time" value={range.to} required aria-invalid={problem?.isError || undefined} aria-describedby={problem ? `${id}-${index}` : undefined} onChange={event => onChange(index, 'to', event.target.value)} /></label>
          <button type="button" className="preference-remove" aria-label={`Remove ${title.toLowerCase()} range ${index + 1}`} onClick={() => onRemove(index)}><Icon name="close" /></button>
        </div>
        {problem && <p id={`${id}-${index}`} className={problem.isError ? 'preference-range-error' : 'preference-range-hint'} role={problem.isError ? 'alert' : undefined}>{problem.text}</p>}
      </div>
    })}</div>
  </section>
}

export default function SchedulingPreferences() {
  const [form, setForm] = useState(emptyForm)
  const [savedSignature, setSavedSignature] = useState(() => JSON.stringify(emptyForm()))
  const [savedAt, setSavedAt] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState(null)
  const [reloadCount, setReloadCount] = useState(0)
  const feedbackRef = useRef(null)
  const noteId = useId()

  useEffect(() => {
    let ignore = false
    getMyPreferences().then(data => {
      if (ignore) return
      const next = formFromServer(data.preferences)
      setForm(next); setSavedSignature(JSON.stringify(next)); setSavedAt(data.preferences?.updatedAt || null)
    }).catch(error => { if (!ignore) setLoadError(preferenceError(error, 'load')) })
      .finally(() => { if (!ignore) setLoading(false) })
    return () => { ignore = true }
  }, [reloadCount])

  function edit(change) { setForm(change); setStatus(null) }
  function toggleDay(field, day) {
    edit(current => ({ ...current, [field]: (current[field].includes(day) ? current[field].filter(value => value !== day) : [...current[field], day])
      .sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)) }))
  }
  function addRange(field) { edit(current => ({ ...current, [field]: [...current[field], { from: '', to: '' }] })) }
  function removeRange(field, index) { edit(current => ({ ...current, [field]: current[field].filter((_, i) => i !== index) })) }
  function changeRange(field, index, name, value) {
    edit(current => ({ ...current, [field]: current[field].map((range, i) => i === index ? { ...range, [name]: value } : range) }))
  }
  function movePriority(index, delta) {
    edit(current => {
      const order = [...current.priorityOrder]
      const target = index + delta
      if (target < 0 || target >= order.length) return current
      ;[order[index], order[target]] = [order[target], order[index]]
      return { ...current, priorityOrder: order }
    })
  }
  const invalidTimes = [...form.preferredTimeRanges, ...form.avoidedTimeRanges].some(range => rangeProblem(range))
  const dirty = JSON.stringify(form) !== savedSignature
  const savedTime = savedAt && Number.isFinite(new Date(savedAt).getTime()) ? savedDate.format(new Date(savedAt)) : null
  const groups = form.groupsText.split(',').map(group => group.trim()).filter(Boolean)
  function fieldFeedback(section) {
    const errors = status?.fieldErrors?.filter(error => error.section === section) || []
    return errors.length > 0 && <div className="preference-field-feedback" id={`preference-error-${section}`} role="alert"><Icon name="alert" /><div>{errors.map(error => <p key={error.message}>{error.message}</p>)}</div></div>
  }
  const hasFieldError = section => status?.fieldErrors?.some(error => error.section === section)

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving || invalidTimes) return
    setSaving(true); setStatus(null)
    try {
      const data = await saveMyPreferences(payload(form))
      const next = formFromServer(data.preferences)
      setForm(next); setSavedSignature(JSON.stringify(next)); setSavedAt(data.preferences?.updatedAt || new Date().toISOString())
      setStatus({ type: 'success', title: 'Preferences saved', headline: 'Your advisor can now view your latest choices.', details: [] })
    } catch (error) {
      setStatus({ type: 'error', ...preferenceError(error) })
    } finally { setSaving(false) }
  }

  useEffect(() => {
    if (!status) return
    feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    if (status.type === 'error') feedbackRef.current?.focus({ preventScroll: true })
  }, [status])

  return <div className="page scheduling-preferences-page">
    <PageHeader title="Scheduling preferences" />
    {loading ? <Loading label="Loading your preferences…" /> : loadError ? <ErrorNotice error={loadError.headline} title={loadError.title} onRetry={loadError.retryable ? () => { setLoading(true); setLoadError(null); setReloadCount(count => count + 1) } : undefined} /> :
      <form onSubmit={handleSubmit} className="preferences-form">
        <div className="preferences-context"><span><Icon name="sliders" />Your timetable preferences</span><span className={dirty ? 'preference-save-state is-unsaved' : 'preference-save-state'} aria-live="polite"><Icon name={dirty ? 'clock' : savedTime ? 'check' : 'info'} />{dirty ? 'Unsaved changes' : savedTime ? `Saved ${savedTime}` : 'Not saved yet'}</span></div>
        <fieldset className="preferences-workspace" disabled={saving}>
          <legend className="sr-only">Scheduling preferences</legend>
          <div className="preferences-main">
            <section className="preferences-days" aria-labelledby="preference-days-heading">
              <header className="preference-section-heading"><span className="preference-section-icon"><Icon name="calendar" /></span><div><h2 id="preference-days-heading">Days</h2></div></header>
              <div className="preference-day-table" role="group" aria-label="Day preferences">
                <div className="preference-day-head" aria-hidden="true"><span>Day</span>{DAY_CHOICES.map(choice => <span key={choice.key}><Icon name={choice.icon} />{choice.label}</span>)}</div>
                {WEEKDAYS.map(day => <div className="preference-day-row" key={day}>
                  <span className="preference-day-label"><span>{day.slice(0, 3)}</span>{day}</span>
                  {DAY_CHOICES.map(choice => {
                    const blocked = choice.key === 'preferredDays' ? form.avoidedDays.includes(day) : choice.key === 'avoidedDays' ? form.preferredDays.includes(day) : false
                    const selected = form[choice.key].includes(day)
                    return <button type="button" key={choice.key} className="preference-day-toggle" aria-label={`${choice.verb} ${day}`} aria-pressed={selected} disabled={blocked}
                      title={blocked ? `Remove ${day} from ${choice.key === 'preferredDays' ? 'Days to avoid' : 'Preferred days'} first.` : `${choice.label}: ${day}`}
                      onClick={() => toggleDay(choice.key, day)}><span className="preference-toggle-mark">{selected && <Icon name="check" />}</span><span className="sr-only">{selected ? 'Selected' : blocked ? 'Unavailable while selected in the opposite preference' : 'Not selected'}</span></button>
                  })}
                </div>)}
              </div>
              <p className="preference-help"><Icon name="info" />A day cannot be both preferred and avoided.</p>
              {fieldFeedback('days')}
            </section>
            <section className="preferences-times" aria-labelledby="preference-times-heading">
              <header className="preference-section-heading"><span className="preference-section-icon"><Icon name="clock" /></span><div><h2 id="preference-times-heading">Time windows</h2></div></header>
              <div className="preference-time-columns">
                <TimeWindows title="Preferred times" icon="sun" ranges={form.preferredTimeRanges} onAdd={() => addRange('preferredTimeRanges')} onRemove={i => removeRange('preferredTimeRanges', i)} onChange={(i, name, value) => changeRange('preferredTimeRanges', i, name, value)} />
                <TimeWindows title="Times to avoid" icon="moon" ranges={form.avoidedTimeRanges} onAdd={() => addRange('avoidedTimeRanges')} onRemove={i => removeRange('avoidedTimeRanges', i)} onChange={(i, name, value) => changeRange('avoidedTimeRanges', i, name, value)} />
              </div>
              {fieldFeedback('times')}
            </section>
            <section className="preferences-details" aria-labelledby="preference-details-heading">
              <header className="preference-section-heading"><span className="preference-section-icon"><Icon name="records" /></span><div><h2 id="preference-details-heading">Groups & notes (optional)</h2></div></header>
              <label className="preference-field"><span>Preferred groups</span><input type="text" value={form.groupsText} placeholder="e.g. G1, G4, T12" aria-invalid={hasFieldError('groups') || undefined} aria-describedby={`${noteId}-groups${hasFieldError('groups') ? ' preference-error-groups' : ''}`} onChange={event => edit({ ...form, groupsText: event.target.value })} /><small id={`${noteId}-groups`}>Separate group numbers with commas.</small></label>
              {fieldFeedback('groups')}
              <label className="preference-field" htmlFor={noteId}><span>Note for your advisor</span><textarea id={noteId} rows={3} maxLength={NOTE_MAX} value={form.note} aria-invalid={hasFieldError('note') || undefined} aria-describedby={`${noteId}-count${hasFieldError('note') ? ' preference-error-note' : ''}`} placeholder="A commute, work commitment, or anything else to consider…" onChange={event => edit({ ...form, note: event.target.value })} /></label>
              <p className="preference-note-count" id={`${noteId}-count`}>{form.note.length} / {NOTE_MAX}</p>
              {fieldFeedback('note')}
            </section>
          </div>
          <aside className="preferences-aside">
            <section aria-labelledby="preference-priority-heading">
              <header className="preference-section-heading"><span className="preference-section-icon"><Icon name="layers" /></span><div><h2 id="preference-priority-heading">Priority order</h2><p>Highest priority first.</p></div></header>
              <ol className="preference-priorities">{form.priorityOrder.map((name, index) => <li key={name}>
                <span className="preference-priority-number">{index + 1}</span><span>{PRIORITY_LABELS[name]}</span>
                <div><button type="button" aria-label={`Move ${PRIORITY_LABELS[name]} up`} disabled={index === 0} onClick={() => movePriority(index, -1)}><Icon name="arrow-up" /></button><button type="button" aria-label={`Move ${PRIORITY_LABELS[name]} down`} disabled={index === form.priorityOrder.length - 1} onClick={() => movePriority(index, 1)}><Icon name="arrow-down" /></button></div>
              </li>)}</ol>
              {fieldFeedback('priorities')}
            </section>
            <section className="preference-summary" aria-labelledby="preference-summary-heading"><h3 id="preference-summary-heading">Your choices</h3><dl>
              {DAY_CHOICES.map(choice => <div key={choice.key}><dt>{PRIORITY_LABELS[choice.key]}</dt><dd>{form[choice.key].length ? form[choice.key].map(day => <span key={day}>{day.slice(0, 3)}</span>) : 'No preference'}</dd></div>)}
              <div><dt>Time windows</dt><dd>{form.preferredTimeRanges.length + form.avoidedTimeRanges.length || 'None added'}</dd></div>
              <div><dt>Groups</dt><dd>{groups.length ? groups.map((group, index) => <span key={`${group}-${index}`}>{group}</span>) : 'No preference'}</dd></div>
            </dl></section>
          </aside>
        </fieldset>
        {status && <div className="preferences-feedback" ref={feedbackRef} tabIndex={-1}><Notice tone={status.type} title={status.title}><p>{status.headline}</p>{status.details.length > 0 && <ul>{status.details.map((detail, i) => <li key={i}>{detail}</li>)}</ul>}</Notice></div>}
        <footer className="preferences-save-bar"><p aria-live="polite">{saving ? 'Saving your preferences…' : status ? null : invalidTimes ? <><Icon name="info" />Finish or remove incomplete time ranges to enable saving.</> : dirty ? 'Unsaved changes — save when you are ready.' : savedAt ? 'Your saved preferences are up to date.' : 'No preferences saved yet. Choose what works for you, then save.'}</p><button type="submit" className="btn btn-primary" disabled={saving || invalidTimes}><Icon name={saving ? 'clock' : 'check'} />{saving ? 'Saving…' : 'Save preferences'}</button></footer>
      </form>}
  </div>
}
