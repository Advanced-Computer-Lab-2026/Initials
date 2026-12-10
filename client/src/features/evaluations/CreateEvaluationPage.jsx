import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/axios'
import Icon from '../../components/Icon'
import { ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { getErrorMessage } from '../../utils/feedback'
import { cairoToIso } from './cairoFormat'
import { RoomsEditor, WindowsEditor, emptyWindow, slotsPerRoom, windowProblem } from './EvaluationFields'
import { createEvaluation, getMyTeachingCourses } from './evaluationApi'
import './Evaluations.css'

// The form is split into three tabs; each validation problem points at the tab that fixes it.
const TABS = [
  { key: 'details', label: 'Evaluation', icon: 'book' },
  { key: 'teams', label: 'Teams and deadline', icon: 'users' },
  { key: 'slots', label: 'Slots', icon: 'calendar' },
]

const initial = {
  courseOfferingId: '', title: '', slotMinutes: '15', minTeamSize: '2', maxTeamSize: '5',
  deadlineDate: '', deadlineTime: '23:59', rooms: [], windows: [emptyWindow()],
}

export default function CreateEvaluationPage() {
  const navigate = useNavigate()
  const [courses, setCourses] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('details')

  useEffect(() => {
    Promise.all([getMyTeachingCourses(), api.get('/course-projects/evaluations', { feedback: false })])
      .then(([allCourses, response]) => {
        const linked = new Set(response.data.projects.map(project => project.courseOffering._id))
        setCourses(allCourses.filter(course => !linked.has(course.offeringId)))
      }).catch(setLoadError)
  }, [])

  const set = (patch) => setForm((current) => ({ ...current, ...patch }))
  const perRoom = slotsPerRoom(form.windows, form.slotMinutes)
  const total = perRoom * form.rooms.length

  function problem() {
    if (!form.courseOfferingId) return { tab: 'details', text: 'Choose a course.' }
    if (!form.title.trim()) return { tab: 'details', text: 'Give the evaluation a title.' }
    const min = Number(form.minTeamSize)
    const max = Number(form.maxTeamSize)
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) return { tab: 'teams', text: 'Team size must be whole numbers, with the maximum at least the minimum.' }
    if (!form.deadlineDate || !form.deadlineTime) return { tab: 'teams', text: 'Set a registration deadline.' }
    const minutes = Number(form.slotMinutes)
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) return { tab: 'slots', text: 'The slot length must be 5 to 240 minutes.' }
    if (form.rooms.length === 0) return { tab: 'slots', text: 'Add at least one room.' }
    const windows = windowProblem(form.windows) || (perRoom === 0 ? 'These times are shorter than one slot.' : '')
    return windows ? { tab: 'slots', text: windows } : null
  }

  // A tab is ticked once nothing on it needs fixing.
  const tabDone = {
    details: Boolean(form.courseOfferingId && form.title.trim()),
    teams: Boolean(Number(form.minTeamSize) >= 1 && Number(form.maxTeamSize) >= Number(form.minTeamSize) && form.deadlineDate && form.deadlineTime),
    slots: form.rooms.length > 0 && !windowProblem(form.windows) && perRoom > 0,
  }
  const tabIndex = TABS.findIndex((t) => t.key === tab)
  const goTo = (key) => { setTab(key); setError('') }

  async function submit(event) {
    event.preventDefault()
    const found = problem()
    if (found) { setError(found.text); setTab(found.tab); return }
    setBusy(true); setError('')
    try {
      const data = await createEvaluation({
        courseOfferingId: form.courseOfferingId,
        title: form.title.trim(),
        slotMinutes: Number(form.slotMinutes),
        minTeamSize: Number(form.minTeamSize),
        maxTeamSize: Number(form.maxTeamSize),
        registrationDeadline: cairoToIso(form.deadlineDate, form.deadlineTime),
        rooms: form.rooms,
        windows: form.windows,
      })
      navigate(`/evaluations/${data.event._id}`, {
        state: { created: { slotsCreated: data.slotsCreated, slotsSkipped: data.slotsSkipped, studentsNotified: data.studentsNotified } },
      })
    } catch (submitError) {
      setError(getErrorMessage(submitError))
      setBusy(false)
    }
  }

  return (
    <div className="page evaluations-page">
      <PageHeader backTo="/evaluations" backLabel="Back to evaluations" title="New evaluation"
        description="Set the days, rooms and slot length. The system creates the slots and tells every enrolled student." />

      {loadError ? <ErrorNotice error={loadError} title="Your courses could not be loaded" />
        : !courses ? <Loading label="Loading your courses…" />
        : courses.length === 0 ? <Notice title="You are not assigned to any course">Evaluations can only be created for courses you teach.</Notice>
        : (
          <form className="eval-create" onSubmit={submit} noValidate>
            <div className="eval-tabs" role="tablist" aria-label="New evaluation sections">
              {TABS.map((t, i) => (
                <button key={t.key} type="button" role="tab" id={`create-tab-${t.key}`} aria-controls={`create-panel-${t.key}`}
                  aria-selected={tab === t.key} onClick={() => goTo(t.key)}>
                  {tabDone[t.key] ? <Icon name="check" className="eval-tab-done" /> : <Icon name={t.icon} />}
                  <span className="eval-tab-step">{i + 1}</span>{t.label}
                </button>
              ))}
            </div>

            {tab === 'details' && (
              <section className="panel" role="tabpanel" id="create-panel-details" aria-labelledby="create-tab-details">
                <header className="panel-header"><p className="eval-panel-lead">What students will see in their notification.</p></header>
                <div className="panel-body form-grid">
                  <label className="field" htmlFor="eval-course"><span className="field-label">Course</span>
                    <select id="eval-course" required value={form.courseOfferingId} disabled={busy} onChange={(e) => set({ courseOfferingId: e.target.value })}>
                      <option value="">Choose a course</option>
                      {courses.map((course) => (
                        <option key={course.offeringId} value={course.offeringId}>{course.courseCode} · {course.courseName}{course.term ? ` · ${course.term}` : ''}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field" htmlFor="eval-title"><span className="field-label">Title</span>
                    <input id="eval-title" required maxLength={120} value={form.title} disabled={busy} placeholder="Milestone 2 evaluation" onChange={(e) => set({ title: e.target.value })} />
                  </label>
                </div>
              </section>
            )}

            {tab === 'teams' && (
              <section className="panel" role="tabpanel" id="create-panel-teams" aria-labelledby="create-tab-teams">
                <header className="panel-header"><p className="eval-panel-lead">Team sizes include the leader. After the deadline only staff can change bookings.</p></header>
                <div className="panel-body form-grid">
                  <label className="field" htmlFor="eval-min"><span className="field-label">Smallest team</span>
                    <input id="eval-min" type="number" min={1} step={1} inputMode="numeric" value={form.minTeamSize} disabled={busy} onChange={(e) => set({ minTeamSize: e.target.value })} />
                  </label>
                  <label className="field" htmlFor="eval-max"><span className="field-label">Largest team</span>
                    <input id="eval-max" type="number" min={1} step={1} inputMode="numeric" value={form.maxTeamSize} disabled={busy} onChange={(e) => set({ maxTeamSize: e.target.value })} />
                  </label>
                  <label className="field" htmlFor="eval-deadline-date"><span className="field-label">Registration deadline</span>
                    <input id="eval-deadline-date" type="date" required value={form.deadlineDate} disabled={busy} onChange={(e) => set({ deadlineDate: e.target.value })} />
                  </label>
                  <label className="field" htmlFor="eval-deadline-time"><span className="field-label">Deadline time (Cairo)</span>
                    <input id="eval-deadline-time" type="time" required value={form.deadlineTime} disabled={busy} onChange={(e) => set({ deadlineTime: e.target.value })} />
                  </label>
                </div>
              </section>
            )}

            {tab === 'slots' && (
              <section className="panel" role="tabpanel" id="create-panel-slots" aria-labelledby="create-tab-slots">
                <header className="panel-header"><p className="eval-panel-lead">Consecutive slots are cut from each time range, in every room.</p></header>
                <div className="panel-body eval-slot-setup">
                  <label className="field eval-slot-length" htmlFor="eval-minutes"><span className="field-label">Slot length (minutes)</span>
                    <input id="eval-minutes" type="number" min={5} max={240} step={5} inputMode="numeric" value={form.slotMinutes} disabled={busy} onChange={(e) => set({ slotMinutes: e.target.value })} />
                  </label>
                  <RoomsEditor rooms={form.rooms} disabled={busy} onChange={(rooms) => set({ rooms })} />
                  <WindowsEditor windows={form.windows} disabled={busy} onChange={(windows) => set({ windows })} />
                </div>
                <footer className="eval-preview" aria-live="polite">
                  <strong>{total}</strong>
                  <span>{total === 1 ? 'slot' : 'slots'} will be created ({perRoom} per room × {form.rooms.length} {form.rooms.length === 1 ? 'room' : 'rooms'}). Slots in the past or clashing with classes are skipped.</span>
                </footer>
              </section>
            )}

            {error && <Notice tone="error" title="The evaluation was not created">{error}</Notice>}
            <div className="form-actions eval-create-actions">
              {tabIndex > 0 && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => goTo(TABS[tabIndex - 1].key)}><Icon name="arrow-left" />Back</button>}
              {tabIndex < TABS.length - 1
                ? <button type="button" className="btn btn-primary" onClick={() => goTo(TABS[tabIndex + 1].key)}>Next: {TABS[tabIndex + 1].label}<Icon name="chevron-right" /></button>
                : <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Creating slots…' : 'Create evaluation and notify students'}</button>}
              <button type="button" className="btn btn-ghost eval-create-cancel" disabled={busy} onClick={() => navigate('/evaluations')}>Cancel</button>
            </div>
          </form>
        )}
    </div>
  )
}
