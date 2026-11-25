import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { ErrorNotice, Loading } from '../../components/ui'
import PaginatedList from '../../components/PaginatedList'
import Icon from '../../components/Icon'
import { creditLimitMessage, focusError, readableError } from './selectionFeedback'
import './CourseSelection.css'

export default function EligibleCourseList({ studentId, termId, onChanged, disabled = false, requiredCourses, alternativeTerm, onChooseTerm }) {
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
        if (!response.ok) throw new Error(body.message || 'Could not load available courses.')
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
  const selected = data?.selectedCourses || []
  const eligibleIds = new Set((data?.courses || []).map(course => course.offeringId))

  function projectLimitReason(course) {
    if (!data.hasBachelorProject) return ''
    if (!data.extraHoursAllowed) return 'Extra hours are not allowed.'
    if (!course.bachelorCategory) return 'Not permitted with the project.'
    if (data.selectedAllCourses.length >= 4) return 'Project limit reached: 4 courses.'
    const count = data.selectedAllCourses.filter(saved => saved.bachelorCategory === course.bachelorCategory).length
    return count >= 2 ? `${course.bachelorCategory === 'core' ? 'Core' : 'Humanities'} limit reached: 2/2.` : ''
  }

  function courseList(courses, removing) {
    const rows = courses.map(course => <div className="builder-course-row" role="listitem" key={course.offeringId}>
        <div className="builder-course-info"><span className="builder-course-name">{course.name}</span><span className="builder-course-meta"><span>{course.code}</span><span>{course.creditHours} credit hours</span></span>{removing && !eligibleIds.has(course.offeringId) && <span className="cell-sub">No longer available for addition.</span>}{!removing && data.canEdit && projectLimitReason(course) && <span className="builder-course-limit">{projectLimitReason(course)}</span>}</div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || !data.canEdit || Boolean(busy) || (removing ? !course.removable : data.missingMandatory > 0 || Boolean(projectLimitReason(course)))} onClick={() => changeCourse(course, removing)} aria-label={`${removing ? 'Remove' : 'Add'} ${course.code}`}>
          {!removing && !busy && <Icon name="plus" />}{busy === course.offeringId ? 'Saving...' : removing ? (course.removable ? 'Remove' : 'Needs review') : 'Add'}
        </button>
      </div>)
    return courses.length > 4
      ? <PaginatedList noun="courses" defaultPageSize={4} showPageSize={false} className="builder-course-list" role="list">{rows}</PaginatedList>
      : <div className="builder-course-list" role="list">{rows}</div>
  }

  const normal = data?.studentType === 'Normal'
  return <section className="course-selection-layout" aria-label="Course selection">
    <div className="course-selection-rail">
      <header className="course-pane-heading"><div><Icon name="book" /><h3>{normal ? 'Courses in draft' : 'Course selection'}</h3></div>{data && <span>{data.selectedAllCourses.length} saved</span>}</header>
      {requiredCourses}
      <section className="selected-course-section" aria-label="Selected additional courses">
        {!normal && <h4>{requiredCourses ? 'Additional courses' : 'Courses in draft'}</h4>}
        {!data && !error && <Loading label="Loading selected courses..." />}
        {data && (selected.length ? courseList(selected, true) : <p className="course-empty-state">No additional courses selected.</p>)}
      </section>
      {data?.hasBachelorProject && <section className="course-project-allowance" aria-label="Bachelor project course limits">
        <div className="course-limit-heading"><h4>Project allowance</h4><details><summary>Course rules</summary><p>At most two core courses and two humanities, including required courses. Permitted humanities: German courses, Seminar, Introduction to Management and Project Management. All accompanying hours require extra-hours approval and payment.</p></details></div>
        {['core', 'humanities'].map(category => {
          const count = data.selectedAllCourses.filter(course => course.bachelorCategory === category).length
          return <div className="course-limit-row" key={category}><span>{category === 'core' ? 'Core' : 'Humanities'}</span><span className="course-limit-track" aria-hidden="true"><span style={{ width: `${Math.min(2, Math.max(0, count)) * 50}%` }} /></span><span>{count} / 2{count >= 2 ? ' full' : ''}</span></div>
        })}
      </section>}
    </div>
    <section className={`course-catalogue${data && !available.length ? ' is-empty' : ''}`} aria-labelledby="eligible-courses-title">
      <header className="course-pane-heading"><div><Icon name="plus" /><h3 id="eligible-courses-title">{data?.normalPlan?.courseworkNow ? 'Semester-10 courses' : 'Available courses'}</h3></div>{data && available.length > 0 && <span>{available.length} courses</span>}</header>
      {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => setReload(value => value + 1)} /></div>}
      {message && <div className="course-save-feedback" role="status"><Icon name="check" /><span>{message}</span></div>}
      {!data && !error && <Loading label="Loading available courses..." />}
      {data && <>
        {!data.canEdit && <p className="course-availability-note"><Icon name="info" />{data.hasDraft ? 'Course changes are locked.' : 'No draft for this term.'}</p>}
        {data.canEdit && data.missingMandatory > 0 && <p className="course-availability-note"><Icon name="info" />Save required courses to enable adding courses.</p>}
        {(data.courses.length > 0 || search) && <label className="builder-course-search"><Icon name="search" /><span className="sr-only">Find an available course</span><input type="search" placeholder="Search by course name or code" value={search} onChange={event => setSearch(event.target.value)} /></label>}
        {available.length ? courseList(available, false) : <div className="course-catalogue-empty" role="status"><Icon name={search ? 'search' : 'book'} /><p>{search ? 'No matching courses' : data.courses.length ? 'All available courses are selected' : 'No courses available for this term'}</p>{search && <span>Try another course name or code.</span>}{!search && data.courses.length === 0 && alternativeTerm && <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || Boolean(busy)} onClick={() => onChooseTerm(alternativeTerm._id)}>View Spring {alternativeTerm.academicYear}</button>}</div>}
      </>}
    </section>
  </section>
}
