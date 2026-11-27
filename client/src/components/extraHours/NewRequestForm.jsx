import { useEffect, useMemo, useState } from 'react'
import api from '../../api/axios'
import { Loading } from '../ui'
import Icon from '../Icon'
import { CostTable, EligibilitySummary, StateMessage } from './ExtraHoursUi'
import { apiErrorMessage, formatEGP } from './extraHoursFormat'
import { approvedCreditHours } from '../../features/student-details/selectionFeedback'

const MAX_COURSES = 10

function useList(url, pick, retry) {
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const key = `${url}:${retry}`
  useEffect(() => {
    if (!url) return
    let cancelled = false
    api
      .get(url)
      .then(({ data }) => {
        if (cancelled) return
        setItems(pick(data))
        setLoaded({ key, error: '', data })
      })
      .catch((err) => {
        if (!cancelled) setLoaded({ key, error: apiErrorMessage(err, 'Could not load the list.') })
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key])
  const status = !url ? 'ready' : loaded.key !== key ? 'loading' : loaded.error ? 'error' : 'ready'
  return { items: url && loaded.key === key ? items : [], data: url && loaded.key === key ? loaded.data : null, status, error: loaded.key === key ? loaded.error : '' }
}

const pickStudents = (data) => data.students ?? []
const pickCourses = (data) => data.courses ?? []
const courseText = (c) => [c.courseCode, c.name].filter(Boolean).join(' — ') || `Course …${String(c.id).slice(-6)}`

export default function NewRequestForm({ onCreated, planContext = null }) {
  const [retry, setRetry] = useState(0)
  const students = useList(planContext ? null : '/advisor/students?advisor=me', pickStudents, retry)
  const [studentId, setStudentId] = useState(planContext?.student.id || '')
  const isPlan = Boolean(planContext)
  const coursesUrl = studentId ? `/extra-hours/courses?student=${encodeURIComponent(studentId)}${isPlan ? `&term=${planContext.term.id}&graduationPlan=${planContext.id}` : ''}` : null
  const courses = useList(coursesUrl, pickCourses, retry)
  const currentTerm = courses.data?.term
  const [selected, setSelected] = useState([])
  const [filter, setFilter] = useState('')
  const [graduating, setGraduating] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [step, setStep] = useState(1)

  const courseById = useMemo(() => new Map(courses.items.map((c) => [String(c.id), c])), [courses.items])
  const selectedCourseHours = selected.reduce((sum, id) => sum + (courseById.get(id)?.creditHours ?? 0), 0)
  const summary = courses.data?.summary
  const projectedHours = (summary?.selectedHours ?? 0) + (isPlan ? 0 : selectedCourseHours)
  const extraHoursNeeded = courses.data?.hasBachelorProject ? projectedHours : Math.max(0, projectedHours - (summary?.standardAllowance ?? 0))
  const activeHours = approvedCreditHours([...(courses.data?.selectedCourses || []), ...selected.map(id => ({ id, creditHours: courseById.get(id)?.creditHours ?? 0 }))], courses.data?.creditApprovals || [])
  const totalHours = Math.max(0, extraHoursNeeded - activeHours)
  const visibleCourses = courses.items.filter((c) => courseText(c).toLowerCase().includes(filter.trim().toLowerCase()))
  const ready = Boolean(studentId && currentTerm) && courses.status === 'ready' && totalHours > 0 && selectedCourseHours >= totalHours && graduating !== ''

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
    term: currentTerm?.id,
    ...(isPlan ? { graduationPlan: planContext.id } : {}),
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

  if (students.status === 'loading') {
    return <StateMessage title="Loading your students and the course list…" />
  }
  if (students.status === 'error') {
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
  if (!isPlan && students.items.length === 0) {
    return <StateMessage title="You have no advising students assigned to you." />
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        send('submit')
      }}
      className="extra-request-form extra-request-wizard" data-step={step}
    >
      <ol className="request-steps" aria-label="Request progress">{[isPlan ? 'Eligibility' : 'Student', 'Courses', 'Review & submit'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
      <div className="eh-request-context">
        {isPlan ? <div className="field"><span>Advising student</span><strong>{planContext.student.fullName} ({planContext.student.studentId})</strong></div> : <label className="field">Advising student
          <select value={studentId} onChange={event => changed(() => { setStudentId(event.target.value); setSelected([]); setFilter(''); setStep(1) })}>
            <option value="">Choose a student...</option>
            {students.items.map(student => <option key={student._id} value={student._id}>{student.fullName} ({student.studentId})</option>)}
          </select>
        </label>}
        {(currentTerm || isPlan) && <div className="field eh-fixed-term"><span>{isPlan ? 'Graduation-plan term' : 'Current academic term'}</span><strong>{(currentTerm || planContext.term).season} {(currentTerm || planContext.term).academicYear}</strong></div>}
      </div>
      {step > 1 && currentTerm && <div className="eh-request-term">{currentTerm.season} {currentTerm.academicYear} - {isPlan ? 'Graduation plan' : 'Current schedule draft'}</div>}
      {step === 1 && courses.status === 'loading' && <Loading label={isPlan ? 'Loading graduation-plan draft...' : 'Loading current-semester draft...'} />}
      {step === 1 && courses.status === 'error' && <div className="eh-draft-message" role="alert"><Icon name="info" /><span>{courses.error}</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => setRetry(n => n + 1)}>Try again</button></div>}

      <fieldset className="extra-request-courses" style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <legend className="field" style={{ marginBottom: 8 }}>
          {isPlan ? 'Planned courses' : 'Unselected courses'} ({selected.length}/{MAX_COURSES} chosen)
        </legend>
        {summary && <dl className="eh-facts" aria-label="Draft credit hours">
          <div><dt>{isPlan ? 'Selected in plan' : 'Selected in draft'}</dt><dd>{summary.selectedHours} hours</dd></div>
          {!isPlan && <div><dt>Total with requested courses</dt><dd>{projectedHours} hours</dd></div>}
          <div><dt>Allowed</dt><dd>{summary.standardAllowance} hours</dd></div>
          <div><dt>Extra hours needed</dt><dd>{extraHoursNeeded} hours</dd></div>
          <div><dt>Already active</dt><dd>{Math.min(extraHoursNeeded, activeHours)} hours</dd></div>
        </dl>}
        {summary && selected.length > 0 && totalHours === 0 && <p className="field-hint">No extra hours are needed for this selection.</p>}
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
          {courses.status === 'loading' && <StateMessage title="Loading this student's courses…" />}
          {courses.status === 'error' && <StateMessage tone="error" title={courses.error} action={<button type="button" className="btn btn-secondary" onClick={() => setRetry(n => n + 1)}>Try again</button>} />}
          {courses.status === 'ready' && visibleCourses.length === 0 && <p className="muted" style={{ margin: 0, padding: 12, textAlign: 'center' }}>{filter ? 'No courses match this filter.' : 'No eligible unselected courses are available for this term.'}</p>}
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
        <span className="muted">Extra hours requested: </span>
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
        {step === 1 && <button type="button" className="btn btn-primary" disabled={!studentId || courses.status !== 'ready' || !currentTerm || graduating === ''} onClick={() => setStep(2)}>Choose courses</button>}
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
