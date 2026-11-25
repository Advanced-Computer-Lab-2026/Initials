import { useEffect, useMemo, useState } from 'react'
import api from '../../api/axios'
import { CostTable, EligibilitySummary, StateMessage } from './ExtraHoursUi'
import { apiErrorMessage, formatEGP } from './extraHoursFormat'

const MAX_COURSES = 10

function useList(url, pick, retry) {
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  useEffect(() => {
    let cancelled = false
    api
      .get(url)
      .then(({ data }) => {
        if (cancelled) return
        setItems(pick(data))
        setLoaded({ key: retry, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ key: retry, error: apiErrorMessage(err, 'Could not load the list.') })
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, retry])
  const status = loaded.key !== retry ? 'loading' : loaded.error ? 'error' : 'ready'
  return { items, status, error: loaded.error }
}

const pickStudents = (data) => data.students ?? []
const pickCourses = (data) => data.courses ?? []
const courseText = (c) => [c.courseCode, c.name].filter(Boolean).join(' — ') || `Course …${String(c.id).slice(-6)}`

export default function NewRequestForm({ onCreated }) {
  const [retry, setRetry] = useState(0)
  const students = useList('/advisor/students?advisor=me', pickStudents, retry)
  const courses = useList('/extra-hours/courses', pickCourses, retry)

  const [studentId, setStudentId] = useState('')
  const [selected, setSelected] = useState([])
  const [filter, setFilter] = useState('')
  const [graduating, setGraduating] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [step, setStep] = useState(1)

  const courseById = useMemo(() => new Map(courses.items.map((c) => [String(c.id), c])), [courses.items])
  const totalHours = selected.reduce((sum, id) => sum + (courseById.get(id)?.creditHours ?? 0), 0)
  const visibleCourses = courses.items.filter((c) => courseText(c).toLowerCase().includes(filter.trim().toLowerCase()))
  const ready = Boolean(studentId) && selected.length > 0 && graduating !== ''

  function changed(update) {
    update()
    setPreview(null)
    setError(null)
  }

  function toggleCourse(id) {
    changed(() =>
      setSelected((previous) => (previous.includes(id) ? previous.filter((x) => x !== id) : [...previous, id]))
    )
  }

  const payload = () => ({
    student: studentId,
    courses: selected,
    requestedHours: totalHours,
    graduatingWithinYear: graduating === 'yes',
  })

  async function send(kind) {
    if (!ready || busy || (kind === 'submit' && !preview?.eligible)) return
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'preview') {
        const { data } = await api.post('/extra-hours/preview', payload())
        setPreview(data)
        setStep(3)
      } else {
        const { data } = await api.post('/extra-hours', payload())
        setStudentId('')
        setSelected([])
        setGraduating('')
        setFilter('')
        setPreview(null)
        onCreated(data)
      }
    } catch (err) {
      setError({
        message: apiErrorMessage(err, 'Something went wrong. Please try again.'),
        reasons: err.response?.data?.reasons ?? [],
      })
    } finally {
      setBusy('')
    }
  }

  if (students.status === 'loading' || courses.status === 'loading') {
    return <StateMessage title="Loading your students and the course list…" />
  }
  if (students.status === 'error' || courses.status === 'error') {
    return (
      <StateMessage
        tone="error"
        title={students.error || courses.error}
        action={
          <button type="button" className="btn btn-secondary" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        }
      />
    )
  }
  if (students.items.length === 0) {
    return <StateMessage title="You have no advising students assigned to you." />
  }
  if (courses.items.length === 0) {
    return <StateMessage title="No courses are available to request." />
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        send('submit')
      }}
      className="extra-request-form extra-request-wizard" data-step={step}
    >
      <ol className="request-steps" aria-label="Request progress">{['Student', 'Courses', 'Review & submit'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
      <label className="field">
        Advising student
        <select  value={studentId} onChange={(e) => changed(() => setStudentId(e.target.value))}>
          <option value="">Choose a student…</option>
          {students.items.map((s) => (
            <option key={s._id} value={s._id}>
              {s.fullName} ({s.studentId})
            </option>
          ))}
        </select>
      </label>

      <fieldset className="extra-request-courses" style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <legend className="field" style={{ marginBottom: 8 }}>
          Courses ({selected.length}/{MAX_COURSES} chosen · {totalHours} credit hours)
        </legend>
        <input
          
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by code or name"
          aria-label="Filter courses"
        />
        <div
          style={{
            maxHeight: 260,
            overflowY: 'auto',
            border: '1px solid var(--border)',
            borderRadius: 8,
            backgroundColor: 'var(--bg-input)',
          }}
        >
          {visibleCourses.length === 0 && <p className="muted" style={{ margin: 0, padding: 12 }}>No courses match this filter.</p>}
          {visibleCourses.map((c) => {
            const id = String(c.id)
            const checked = selected.includes(id)
            const blocked = !checked && selected.length >= MAX_COURSES
            return (
              <label
                key={id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderBottom: '1px solid var(--border)',
                  cursor: blocked ? 'not-allowed' : 'pointer',
                  opacity: blocked ? 0.55 : 1,
                }}
              >
                <input type="checkbox" checked={checked} disabled={blocked} onChange={() => toggleCourse(id)} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{courseText(c)}</span>
                <span className="muted" style={{ whiteSpace: 'nowrap' }}>{c.creditHours} h</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="extra-request-graduation" style={{ border: 'none', margin: 0, padding: 0 }}>
        <legend className="field" style={{ marginBottom: 8 }}>Is the student graduating within one year?</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {[
            ['yes', 'Yes (may go up to the 34-hour maximum)'],
            ['no', 'No (at most 3 hours above the standard allowance)'],
          ].map(([value, text]) => (
            <label key={value} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="radio"
                name="graduating"
                value={value}
                checked={graduating === value}
                onChange={() => changed(() => setGraduating(value))}
              />
              {text}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="extra-request-hours" style={{ margin: 0 }}>
        <span className="muted">Requested hours: </span>
        <strong>{totalHours}</strong>
      </p>

      {preview && (
        <section
          aria-live="polite"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 12,
            borderRadius: 8,
            border: `1px solid ${preview.eligible ? 'var(--accent)' : 'var(--danger)'}`,
          }}
        >
          <strong className={preview.eligible ? 'text-success' : 'text-danger'}>
            {preview.eligible
              ? `Eligible. Total cost ${formatEGP(preview.totalCost)}.`
              : 'Not eligible for these extra hours.'}
          </strong>
          <CostTable courses={preview.courses} totalHours={preview.totalHours} totalCost={preview.totalCost} />
          <EligibilitySummary eligibility={preview.eligibility} />
        </section>
      )}

      {error && (
        <div role="alert" className="text-danger">
          <strong>{error.message}</strong>
          {error.reasons.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
              {error.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {step > 1 && <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => setStep(value => value - 1)}>Back</button>}
        {step === 1 && <button type="button" className="btn btn-primary" disabled={!studentId || graduating === ''} onClick={() => setStep(2)}>Choose courses</button>}
        {step === 2 &&
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!ready || Boolean(busy)}
          onClick={() => send('preview')}
        >
          {busy === 'preview' ? 'Checking…' : 'Check eligibility and cost'}
        </button>}
        {step === 3 &&
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!ready || !preview?.eligible || Boolean(busy)}
        >
          {busy === 'submit' ? 'Submitting…' : 'Submit request'}
        </button>}
      </div>
    </form>
  )
}
