import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { StatusBadge, errorList, errorText, termLabel } from './shared'

// Advisor plan editor: create (Req 103), edit (104), delete (105), save as a private draft (106)
// and submit to the coordinator (107). The server checks every planning rule again on save.
//
//   /advisor/graduation-plans/new?student=61-1004   a new plan
//   /advisor/graduation-plans/:planId              an existing draft

const idOf = (value) => String(value?._id || value?.id || value || '')

export default function PlanEditorPage() {
  const { planId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [plan, setPlan] = useState(null)
  const [options, setOptions] = useState(null)
  const [loadError, setLoadError] = useState('')
  // termId -> [courseId], one entry per term the student can still be planned into.
  const [placement, setPlacement] = useState({})
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState(null) // { complete, missing } from the last save or load
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Load the plan (when editing) and the planning options for its student.
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoadError('')
      try {
        let existing = null
        let studentKey = searchParams.get('student')
        if (planId) {
          const { data } = await api.get(`/graduation-plans/${planId}`)
          existing = data.plan
          studentKey = existing.student?.studentId || idOf(existing.student)
          if (!cancelled) {
            setSaveState({ complete: data.complete, missing: data.missing || [] })
            setErrors(data.problems || [])
          }
        }
        if (!studentKey) throw new Error('Choose a student first.')
        const { data: planning } = await api.get(`/graduation-plans/students/${encodeURIComponent(studentKey)}/planning-options`)
        if (cancelled) return
        const start = Object.fromEntries(planning.nextTerms.map((term) => [idOf(term), []]))
        for (const entry of existing?.terms || []) start[idOf(entry.term)] = (entry.courses || []).map(idOf)
        setPlan(existing)
        setOptions(planning)
        setPlacement(start)
        setDirty(false)
      } catch (error) {
        if (!cancelled) setLoadError(errorText(error))
      }
    }
    load()
    return () => { cancelled = true }
  }, [planId, searchParams])

  // Every remaining course, with the requirement it belongs to.
  const courseMap = useMemo(() => {
    const map = new Map()
    for (const requirement of options?.requirements || []) {
      for (const course of requirement.courses) if (!map.has(idOf(course))) map.set(idOf(course), { ...course, requirement: requirement.label })
    }
    return map
  }, [options])

  // Terms on screen: the next terms, plus any older term still saved in the plan.
  const terms = useMemo(() => {
    if (!options) return []
    const next = options.nextTerms.map((term) => ({ ...term, id: idOf(term), isNext: true }))
    const saved = (plan?.terms || []).map((entry) => entry.term).filter((term) => term && !next.some((item) => item.id === idOf(term)))
    return [...next, ...saved.map((term) => ({ ...term, id: idOf(term), isNext: false }))]
  }, [options, plan])

  const placed = new Set(Object.values(placement).flat())

  // What each requirement still needs, counted from what is on screen right now.
  const stillNeeded = (options?.requirements || []).map((requirement) => {
    const count = requirement.courses.filter((course) => placed.has(idOf(course))).length
    return { label: requirement.label, needed: requirement.needed - count, over: count > requirement.needed }
  }).filter((item) => item.needed !== 0)

  function addCourse(termId, courseId) {
    if (!courseId) return
    setPlacement((current) => ({ ...current, [termId]: [...(current[termId] || []), courseId] }))
    setDirty(true)
  }

  function removeCourse(termId, courseId) {
    setPlacement((current) => ({ ...current, [termId]: current[termId].filter((id) => id !== courseId) }))
    setDirty(true)
  }

  const body = () => ({
    terms: Object.entries(placement).filter(([, courseIds]) => courseIds.length > 0).map(([termId, courseIds]) => ({ termId, courseIds })),
  })

  async function save() {
    setBusy(true); setErrors([])
    try {
      const { data } = planId
        ? await api.put(`/graduation-plans/${planId}`, body(), { feedback: false })
        : await api.post('/graduation-plans', { studentId: options.student.studentId, ...body() }, { feedback: false })
      setSaveState({ complete: data.complete, missing: data.missing || [], message: data.message })
      setPlan(data.plan)
      setDirty(false)
      if (!planId) navigate(`/advisor/graduation-plans/${data.plan._id}`, { replace: true })
    } catch (error) {
      setErrors(errorList(error))
    } finally { setBusy(false) }
  }

  async function submit() {
    setBusy(true); setErrors([])
    try {
      await api.patch(`/graduation-plans/${planId}/submit`)
      navigate('/advisor/graduation-plans')
    } catch (error) {
      setErrors(errorList(error))
    } finally { setBusy(false) }
  }

  async function remove() {
    setBusy(true)
    try {
      await api.delete(`/graduation-plans/${planId}`)
      navigate('/advisor/graduation-plans')
    } catch (error) {
      setErrors(errorList(error)); setConfirmDelete(false)
    } finally { setBusy(false) }
  }

  if (loadError) {
    return (
      <div className="page">
        <PageHeader title="Graduation plan" backTo="/advisor/graduation-plans" backLabel="Back to graduation plans" />
        <ErrorNotice error={loadError} title="This plan could not be opened" />
      </div>
    )
  }
  if (!options) return <div className="page"><PageHeader title="Graduation plan" /><Loading label="Loading the student’s remaining courses…" /></div>

  const exitExamCourse = options.exitExamCourseId && courseMap.get(String(options.exitExamCourseId))
  const canSubmit = Boolean(planId) && !dirty && saveState?.complete && errors.length === 0

  return (
    <div className="page">
      <PageHeader
        title={`Graduation plan: ${options.student.fullName}`}
        description={`${options.student.studentId} · up to ${options.creditLimit} credit hours per term`}
        backTo="/advisor/graduation-plans"
        backLabel="Back to graduation plans"
        actions={plan && <StatusBadge status={plan.status} />}
      />

      <div className="stack">
        {plan?.responseNote && <Notice tone="info" title="The coordinator returned this plan">{plan.responseNote}</Notice>}
        {exitExamCourse && <Notice tone="info" title="Approved exit exam">{exitExamCourse.courseCode} can be left out of the plan: the student takes the exit exam instead.</Notice>}
        {options.nextTerms.length === 0 && <Notice tone="error" title="No upcoming terms">There are no upcoming terms yet, so courses cannot be planned. An administrator needs to add the next terms.</Notice>}

        {errors.length > 0 && (
          <Notice tone="error" title="The plan breaks the planning rules">
            <ul style={{ margin: 0, paddingLeft: 18 }}>{errors.map((message) => <li key={message}>{message}</li>)}</ul>
          </Notice>
        )}
        {saveState?.message && !dirty && errors.length === 0 && <Notice tone="success">{saveState.message}</Notice>}

        {terms.map((term) => {
          const ids = placement[term.id] || []
          const hours = ids.reduce((sum, id) => sum + (courseMap.get(id)?.creditHours || 0), 0)
          // Only unplaced courses offered in this term's season.
          const available = [...courseMap.values()].filter((course) => !placed.has(idOf(course))
            && (!course.offeringSeason?.length || course.offeringSeason.includes(term.season)))
          const byRequirement = available.reduce((groups, course) => {
            (groups[course.requirement] ||= []).push(course)
            return groups
          }, {})
          return (
            <section className="panel" key={term.id}>
              <div className="panel-header">
                <div><h2>{termLabel(term)}</h2>{!term.isNext && <p>This term is no longer upcoming. Move its courses to an upcoming term.</p>}</div>
                <span className={hours > options.creditLimit ? 'field-error' : 'muted'}>{hours} / {options.creditLimit} credit hours</span>
              </div>
              <div className="panel-body stack">
                {ids.length === 0 ? <p className="muted" style={{ margin: 0 }}>No courses in this term yet.</p> : (
                  <ul className="tag-list">
                    {ids.map((id) => {
                      const course = courseMap.get(id)
                      return (
                        <li key={id}>
                          <button type="button" className="chip" onClick={() => removeCourse(term.id, id)} aria-label={`Remove ${course?.courseCode || 'course'} from ${termLabel(term)}`} disabled={busy}>
                            {course ? `${course.courseCode} · ${course.creditHours} h` : 'Course no longer remaining'} ✕
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {term.isNext && (
                  <select aria-label={`Add a course to ${termLabel(term)}`} value="" onChange={(event) => addCourse(term.id, event.target.value)} disabled={busy || available.length === 0} style={{ maxWidth: 520 }}>
                    <option value="">{available.length ? 'Add a course…' : 'No remaining course is offered in this term'}</option>
                    {Object.entries(byRequirement).map(([label, courses]) => (
                      <optgroup key={label} label={label}>
                        {courses.map((course) => <option key={idOf(course)} value={idOf(course)}>{course.courseCode} · {course.name} ({course.creditHours} h)</option>)}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>
            </section>
          )
        })}

        <section className="panel">
          <div className="panel-header"><div><h2>Still to plan</h2><p>A plan can only be submitted when every remaining course is placed.</p></div></div>
          <div className="panel-body">
            {stillNeeded.length === 0 ? <p style={{ margin: 0 }}>Every remaining course is placed.</p> : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {stillNeeded.map((item) => (
                  <li key={item.label} className={item.over ? 'field-error' : undefined}>
                    {item.over ? `${item.label}: ${-item.needed} more than needed` : `${item.label}: ${item.needed} more`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="form-actions" style={{ justifyContent: 'space-between' }}>
          <div className="row-actions">
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
            {planId && (
              <button type="button" className="btn btn-secondary" onClick={submit} disabled={busy || !canSubmit}
                title={canSubmit ? undefined : dirty ? 'Save your changes first' : 'Place every remaining course first'}>
                Submit to coordinator
              </button>
            )}
          </div>
          {planId && (confirmDelete ? (
            <div className="row-actions">
              <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>Confirm delete</button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </div>
          ) : <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(true)} disabled={busy}>Delete plan</button>)}
        </div>
        {dirty && <p className="muted" role="status">You have unsaved changes.</p>}
      </div>
    </div>
  )
}
