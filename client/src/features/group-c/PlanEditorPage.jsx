import Icon from '../../components/Icon'
import Pagination from '../../components/Pagination'
import '../../styles/AdvisorPortal.css'
import './GraduationPlanning.css'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { StatusBadge, errorList, errorText, termLabel } from './shared'


const idOf = (value) => String(value?._id || value?.id || value || '')

export default function PlanEditorPage() {
  const { planId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [plan, setPlan] = useState(null)
  const [options, setOptions] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [placement, setPlacement] = useState({})
  const [dirty, setDirty] = useState(false)
  const [saveState, setSaveState] = useState(null)
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [activeTerm, setActiveTerm] = useState('')
  const [coursePage, setCoursePage] = useState(1)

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

  const courseMap = useMemo(() => {
    const map = new Map()
    for (const requirement of options?.requirements || []) {
      for (const course of requirement.courses) if (!map.has(idOf(course))) map.set(idOf(course), { ...course, requirement: requirement.label })
    }
    return map
  }, [options])

  const terms = useMemo(() => {
    if (!options) return []
    const next = options.nextTerms.map((term) => ({ ...term, id: idOf(term), isNext: true }))
    const saved = (plan?.terms || []).map((entry) => entry.term).filter((term) => term && !next.some((item) => item.id === idOf(term)))
    return [...next, ...saved.map((term) => ({ ...term, id: idOf(term), isNext: false }))]
  }, [options, plan])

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
      <div className="page advisor-portal plan-editor">
        <PageHeader title="Graduation plan" backTo="/advisor/graduation-plans" backLabel="Back to graduation plans" />
        <ErrorNotice error={loadError} title="This plan could not be opened" />
      </div>
    )
  }
  if (!options) return <div className="page advisor-portal plan-editor"><PageHeader title="Graduation plan" /><Loading label="Loading the student’s remaining courses…" /></div>

  const exitExamCourse = options.exitExamCourseId && courseMap.get(String(options.exitExamCourseId))
  const selectedTerm = terms.find(term => term.id === activeTerm) ?? terms[0]
  const canSubmit = Boolean(planId) && !dirty && saveState?.complete && errors.length === 0
  const placed = new Set(Object.values(placement).flat())
  const totalCourses = options.requirements.reduce((sum, requirement) => sum + requirement.needed, 0)
  const plannedCourses = options.requirements.reduce((sum, requirement) => sum + Math.min(requirement.needed, requirement.courses.filter(course => placed.has(idOf(course))).length), 0)

  return (
    <div className="page advisor-portal plan-editor">
      <PageHeader
        title={`Graduation plan: ${options.student.fullName}`}
        description={`${options.student.studentId} · up to ${options.creditLimit} credit hours per term`}
        backTo="/advisor/graduation-plans"
        backLabel="Back to graduation plans"
        actions={<>{plan && <StatusBadge status={plan.status} />}
        <div className="plan-actions">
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
        </>}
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

        <div className="planning-workspace">
          <aside className="planning-sidebar"><nav className="planning-terms" aria-label="Planning terms"><div className="planning-overview"><h2>Academic terms</h2>
          <div className="planning-progress"><span role="status">{plannedCourses} of {totalCourses} courses planned</span><progress value={plannedCourses} max={totalCourses || 1} aria-label="Courses planned" /></div></div>{terms.map(term => {const ids=placement[term.id]||[];const hours=ids.reduce((sum,id)=>sum+(courseMap.get(id)?.creditHours||0),0);return <button key={term.id} type="button" aria-pressed={term.id===(activeTerm||terms[0]?.id)} onClick={()=>{setActiveTerm(term.id); setCoursePage(1)}}><strong>{termLabel(term)}</strong><span>{ids.length} {ids.length === 1 ? 'course' : 'courses'} · {hours}/{options.creditLimit} hours</span>{!term.isNext && <small>Past term</small>}</button>})}</nav>
            <section className="panel planning-selected"><div className="panel-header"><h2>Selected courses</h2></div><div className="panel-body">
              {(placement[selectedTerm?.id] || []).length === 0 ? <p className="planning-empty">No courses selected.</p> : <ul className="planned-course-list">{(placement[selectedTerm?.id] || []).map(id => <li key={id}><span title={courseMap.get(id)?.name}>{courseMap.get(id)?.courseCode || 'Unknown course'}</span><button type="button" disabled={busy} onClick={() => removeCourse(selectedTerm.id, id)} aria-label={`Remove ${courseMap.get(id)?.courseCode || 'course'}`}><Icon name="close" /></button></li>)}</ul>}
            </div></section>
          </aside>
          <div className="planning-term-content">
        {terms.filter(term => term.id === (activeTerm || terms[0]?.id)).map((term) => {
          const ids = placement[term.id] || []
          const hours = ids.reduce((sum, id) => sum + (courseMap.get(id)?.creditHours || 0), 0)
          const offeredCourses = options.requirements.flatMap(requirement => requirement.courses.filter(course => (course.offeringSeason || []).includes(term.season)).map(course => ({ requirement, course })))
          const page = Math.min(coursePage, Math.max(1, Math.ceil(offeredCourses.length / 4)))
          const visibleCourses = offeredCourses.slice((page - 1) * 4, page * 4)
          return (
            <section className="panel" key={term.id}>
              <div className="panel-header">
                <div><h2>{termLabel(term)}</h2>{!term.isNext && <p>This term is no longer upcoming. Move its courses to an upcoming term.</p>}</div>
                <span className={hours > options.creditLimit ? 'field-error' : 'muted'}>{hours} / {options.creditLimit} credit hours</span>
              </div>
              <div className="panel-body stack">
                <div className="planning-checklist" role="group" aria-label="Courses">
                  {offeredCourses.length === 0 && <p className="planning-empty">No courses are offered in this term.</p>}
                  {(options.requirements || []).map(requirement => {
                    const courses = visibleCourses.filter(item => item.requirement === requirement).map(item => item.course)
                    if (!courses.length) return null
                    return <fieldset key={requirement.label}><legend>{requirement.label}</legend><div className="planning-course-grid">{courses.map(course => {
                    const id = idOf(course)
                    const checked = ids.includes(id)
                    const assignedTerm = terms.find(item => (placement[item.id] || []).includes(id))
                    const offered = !course.offeringSeason?.length || course.offeringSeason.includes(term.season)
                    const reason = !checked && assignedTerm ? `Planned in ${termLabel(assignedTerm)}` : !checked && !term.isNext ? 'Choose an upcoming term' : !checked && !offered ? `Offered in ${(course.offeringSeason || []).join(', ')}` : ''
                    return <label className="planning-course-option" key={id}><input type="checkbox" checked={checked} disabled={busy || Boolean(reason)} onChange={() => checked ? removeCourse(term.id, id) : addCourse(term.id, id)} /><span><strong>{course.courseCode}</strong> {course.name}{reason && <small>{reason}</small>}</span></label>
                  })}</div></fieldset>})}
                </div>
                <Pagination page={page} pageSize={4} totalItems={offeredCourses.length} noun="courses" onPageChange={setCoursePage} />
              </div>
            </section>
          )
        })}

          </div>
        </div>



      </div>
    </div>
  )
}
