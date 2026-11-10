import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading, Notice } from '../../components/ui'
import DataTable from '../../components/DataTable'
import { creditLimitMessage, focusError, readableError } from './selectionFeedback'

export default function EligibleCourseList({ studentId, termId, onChanged, disabled = false }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState('')
  const [reload, setReload] = useState(0)
  const errorRef = useRef(null)
  function reportError(message) { setError(message); focusError(errorRef) }

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/eligible-courses?termId=${encodeURIComponent(termId)}`, { headers: authHeader(), signal: controller.signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.message || 'Could not load eligible courses.')
        if (!controller.signal.aborted) setData(body)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, reload])

  async function changeCourse(course, removing) {
    if (!removing) {
      if (data.missingMandatory) return reportError('Select and save all available required courses above before adding other courses.')
      if (data.hasBachelorProject && !data.extraHoursAllowed) return reportError('This student cannot receive extra hours for courses alongside the bachelor project.')
      if (data.hasBachelorProject) {
        const categoryCount = data.selectedAllCourses.filter(saved => saved.bachelorCategory === course.bachelorCategory).length
        if (!course.bachelorCategory) return reportError('Only core courses and the permitted humanities can accompany the bachelor project.')
        if (data.selectedAllCourses.length >= 4 || categoryCount >= 2) return reportError('With the bachelor project, keep at most two core courses and two permitted humanities. Remove a course before adding another.')
      }
      const issue = creditLimitMessage([...data.selectedAllCourses, { id: course.courseId, creditHours: course.creditHours }], data.allowedHours, data.creditApprovals, data.extraHoursAllowed)
      if (issue) return reportError(issue)
    }
    setBusy(course.offeringId); setError(''); setMessage('')
    try {
      const path = `${API_BASE_URL}/advising-drafts/${studentId}/courses`
      const response = await fetch(removing ? `${path}/${course.offeringId}?termId=${encodeURIComponent(termId)}` : path, {
        method: removing ? 'DELETE' : 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' },
        ...(!removing ? { body: JSON.stringify({ termId, offeringId: course.offeringId }) } : {}),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.message || 'Could not update the draft.')
      setMessage(body.message)
      onChanged(body.schedule)
      setReload(value => value + 1)
    } catch (err) { reportError(readableError(err)) }
    finally { setBusy('') }
  }

  const matches = course => `${course.code} ${course.name}`.toLowerCase().includes(search.trim().toLowerCase())
  const available = data?.courses.filter(course => !course.alreadySelected && matches(course)) || []
  const selected = data?.selectedCourses.filter(matches) || []
  const eligibleIds = new Set((data?.courses || []).map(course => course.offeringId))

  function table(courses, removing) {
    return <DataTable flush>
      <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Action</th></tr></thead>
      <tbody>{courses.map(course => <tr key={course.offeringId}>
        <td><strong>{course.code}</strong><span className="cell-sub">{course.name}</span>{removing && !eligibleIds.has(course.offeringId) && <span className="cell-sub">No longer eligible for addition. You can remove it from this draft.</span>}</td>
        <td>{course.creditHours}</td>
        <td><button type="button" className="btn btn-secondary btn-sm" disabled={disabled || !data.canEdit || Boolean(busy) || (removing ? !course.removable : data.missingMandatory > 0)} onClick={() => changeCourse(course, removing)} aria-label={`${removing ? 'Remove' : 'Add'} ${course.code}`}>
          {busy === course.offeringId ? 'Saving...' : removing ? (course.removable ? 'Remove' : 'Needs review') : 'Add to draft'}
        </button></td>
      </tr>)}</tbody>
    </DataTable>
  }

  return <section className="draft-section" aria-labelledby="eligible-courses-title">
    <h3 id="eligible-courses-title">{data?.normalPlan?.courseworkNow ? 'Semester-10 coursework' : data?.studentType === 'Normal' ? 'Accompanying courses' : 'Other eligible courses'} {data && <Badge plain>{data.courses.length}</Badge>}</h3>
    <p className="field-hint">{data ? `${data.term.season} ${data.term.academicYear}. ` : ''}{data?.normalPlan?.courseworkNow ? `Semester-10 coursework is taken in semester ${data.normalPlan.currentSemester}; the project semester is ${data.normalPlan.projectSemester}. Regular credit-hour limits apply.` : data?.studentType === 'Normal' ? 'Select or exchange the courses that accompany the bachelor project.' : 'Add courses after selecting the required courses above.'}</p>
    {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
    {message && <Notice tone="success">{message}</Notice>}
    {!data && !error && <Loading label="Checking course eligibility..." />}
    {data && <div className="stack">
      {!data.canEdit && <p className="selection-help">{data.hasDraft ? 'Reopen this schedule before changing its courses.' : 'Create a draft above before adding courses.'}</p>}
      {data.canEdit && data.missingMandatory > 0 && <p className="selection-help">Save all available required courses above to enable adding other courses.</p>}
      {(data.courses.length > 0 || data.selectedCourses.length > 0) && <label className="field"><span className="field-label">Find a course</span><input type="search" placeholder="Course name or code" value={search} onChange={event => setSearch(event.target.value)} /></label>}
      {selected.length > 0 && <><h4>Non-mandatory courses in this draft</h4>{table(selected, true)}</>}
      <h4>Available to add</h4>
      {available.length > 0 ? table(available, false) : <p className="field-hint">{search ? 'No courses match your search.' : 'No other eligible courses are available in this term.'}</p>}
      {data.hasBachelorProject && <p className="field-hint">With the bachelor project: {data.selectedAllCourses.filter(course => course.bachelorCategory === 'core').length}/2 core courses and {data.selectedAllCourses.filter(course => course.bachelorCategory === 'humanities').length}/2 humanities, including required courses. Permitted humanities are German courses, Seminar, Introduction to Management and Project Management. All accompanying course hours follow the extra-hours approval and payment process.</p>}
    </div>}
  </section>
}
