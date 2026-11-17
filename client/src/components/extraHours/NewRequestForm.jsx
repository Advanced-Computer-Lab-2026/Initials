// Req 83: the advisor's form for requesting extra credit hours for one of their advising students.
// The server prices the request and checks every rule; the form only collects the choices,
// shows the server's preview and submits.
import { useEffect, useMemo, useState } from 'react'
import api from '../../api/axios'
import { CostTable, EligibilitySummary, StateMessage } from './ExtraHoursUi'
import { apiErrorMessage, disabledStyle, formatEGP, styles } from './extraHoursFormat'

const MAX_COURSES = 10

// Loads a list once; status is 'loading' until the matching load (by retry count) finishes.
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
    // pick is a stable module-level function at every call site.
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
  const [selected, setSelected] = useState([]) // course ids, in the order picked
  const [filter, setFilter] = useState('')
  const [graduating, setGraduating] = useState('') // '' | 'yes' | 'no'
  const [preview, setPreview] = useState(null) // server preview for the current choices
  const [busy, setBusy] = useState('') // '' | 'preview' | 'submit'
  const [error, setError] = useState(null) // { message, reasons }

  const courseById = useMemo(() => new Map(courses.items.map((c) => [String(c.id), c])), [courses.items])
  const totalHours = selected.reduce((sum, id) => sum + (courseById.get(id)?.creditHours ?? 0), 0)
  const visibleCourses = courses.items.filter((c) => courseText(c).toLowerCase().includes(filter.trim().toLowerCase()))
  const ready = Boolean(studentId) && selected.length > 0 && graduating !== ''

  // Any change makes the last preview out of date.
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
    if (!ready || busy) return
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'preview') {
        const { data } = await api.post('/extra-hours/preview', payload())
        setPreview(data)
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
          <button type="button" style={styles.secondaryButton} onClick={() => setRetry((n) => n + 1)}>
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
      style={{ ...styles.card, display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      <label style={styles.label}>
        Advising student
        <select style={styles.input} value={studentId} onChange={(e) => changed(() => setStudentId(e.target.value))}>
          <option value="">Choose a student…</option>
          {students.items.map((s) => (
            <option key={s._id} value={s._id}>
              {s.fullName} ({s.studentId})
            </option>
          ))}
        </select>
      </label>

      <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <legend style={{ ...styles.label, marginBottom: 8 }}>
          Courses ({selected.length}/{MAX_COURSES} chosen · {totalHours} credit hours)
        </legend>
        <input
          style={styles.input}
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
          {visibleCourses.length === 0 && <p style={{ ...styles.muted, margin: 0, padding: 12 }}>No courses match this filter.</p>}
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
                <span style={{ ...styles.muted, whiteSpace: 'nowrap' }}>{c.creditHours} h</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
        <legend style={{ ...styles.label, marginBottom: 8 }}>Is the student graduating within one year?</legend>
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

      <p style={{ margin: 0 }}>
        <span style={styles.muted}>Requested hours: </span>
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
          <strong style={preview.eligible ? { color: 'var(--accent)' } : styles.errorText}>
            {preview.eligible
              ? `Eligible. Total cost ${formatEGP(preview.totalCost)}.`
              : 'Not eligible for these extra hours.'}
          </strong>
          <CostTable courses={preview.courses} totalHours={preview.totalHours} totalCost={preview.totalCost} />
          <EligibilitySummary eligibility={preview.eligibility} />
        </section>
      )}

      {error && (
        <div role="alert" style={styles.errorText}>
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
        <button
          type="button"
          style={{ ...styles.secondaryButton, ...(!ready || busy ? disabledStyle : {}) }}
          disabled={!ready || Boolean(busy)}
          onClick={() => send('preview')}
        >
          {busy === 'preview' ? 'Checking…' : 'Check eligibility and cost'}
        </button>
        <button
          type="submit"
          style={{ ...styles.primaryButton, ...(!ready || busy ? disabledStyle : {}) }}
          disabled={!ready || Boolean(busy)}
        >
          {busy === 'submit' ? 'Submitting…' : 'Submit request'}
        </button>
      </div>
    </form>
  )
}
