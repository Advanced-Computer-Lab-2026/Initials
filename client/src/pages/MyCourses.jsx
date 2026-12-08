import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import DataTable from '../components/DataTable'
import PaginatedList from '../components/PaginatedList'
import '../styles/AdvisorPortal.css'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'
import { InstructorCourseProject } from './CourseProjects'

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' }
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const byDayThenTime = (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime)

export default function MyCourses() {
  const { user } = useAuth()
  const [courses, setCourses] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [projects, setProjects] = useState(null)
  const [projectError, setProjectError] = useState(null)
  const [projectReload, setProjectReload] = useState(0)
  const isInstructor = user.role === 'dr'

  useEffect(() => {
    const controller = new AbortController()
    api.get('/teaching/me', { signal: controller.signal })
      .then(({ data }) => { setCourses(data.courses || []); setError('') })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
    return () => controller.abort()
  }, [reload])

  useEffect(() => {
    if (!isInstructor) return
    let activeRequest
    function loadProjects() {
      activeRequest?.abort()
      const controller = new AbortController()
      activeRequest = controller
      api.get('/course-projects', { signal: controller.signal })
        .then(({ data }) => {
          if (controller.signal.aborted) return
          setProjects(data.projects)
          setProjectError(null)
        })
        .catch(err => { if (!controller.signal.aborted) setProjectError(err) })
    }
    loadProjects()
    window.addEventListener('focus', loadProjects)
    const refresh = window.setInterval(() => {
      if (!document.hidden) loadProjects()
    }, 30_000)
    return () => {
      activeRequest?.abort()
      window.removeEventListener('focus', loadProjects)
      window.clearInterval(refresh)
    }
  }, [isInstructor, projectReload])

  const projectOfferingId = project => project.courseOffering?._id || project.courseOffering
  function saveProject(project) {
    setProjects(previous => [...(previous || []).filter(item => item.id !== project.id), project])
    setProjectReload(value => value + 1)
  }

  return (
    <div className="page advisor-portal">
      <PageHeader title="My courses" />
      {projectError && <ErrorNotice error={projectError} title="Could not load course projects"
        onRetry={() => setProjectReload(value => value + 1)} />}

      {error ? <ErrorNotice error={error} title="Your courses could not be loaded" onRetry={() => { setCourses(null); setReload((value) => value + 1) }} />
        : !courses ? <Loading label="Loading your courses…" />
        : courses.length === 0 ? (
          <EmptyState title="No courses yet">You’ll see a course here once an administrator adds you to its teaching team.</EmptyState>
        ) : (
          <PaginatedList defaultPageSize={4} showPageSize={false} noun="courses" className="teaching-course-list">
            {courses.map((course) => (
              <details open className="panel teaching-offering" key={course.offeringId} aria-labelledby={`course-${course.offeringId}`}>
                <summary className="panel-header">
                  <div>
                    <h2 id={`course-${course.offeringId}`}>{course.courseCode} · {course.courseName}</h2>
                    <p>{[course.term, course.creditHours != null && `${course.creditHours} credit hours`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Badge tone={course.isPublished ? 'success' : 'neutral'}>{course.isPublished ? 'Published' : 'Draft'}</Badge>
                </summary>
                {course.sessions.length === 0 ? (
                  <EmptyState boxed={false} title="No sessions assigned to you yet">You’re on this course’s teaching team, but none of its sessions has your name on it.</EmptyState>
                ) : (
                  <DataTable flush paginate defaultPageSize={5} pageSizes={[5, 10, 20]}>
                    <caption>{course.courseCode}: sessions you teach</caption>
                    <thead><tr><th scope="col">Session</th><th scope="col">Day</th><th scope="col">Time</th><th scope="col">Room</th></tr></thead>
                    <tbody>{[...course.sessions].sort(byDayThenTime).map((session) => (
                      <tr key={session.id}>
                        <td><span className="cell-title">{TYPE_LABELS[session.type] || session.type}</span><span className="cell-sub">{session.type === 'lecture' ? 'Group' : 'Tutorial'} {session.groupNumber}</span></td>
                        <td>{session.day}</td>
                        <td className="nowrap">{session.startTime}–{session.endTime}</td>
                        <td>{session.room}</td>
                      </tr>
                    ))}</tbody>
                  </DataTable>
                )}
                {isInstructor && <InstructorCourseProject course={course}
                  project={projects?.find(project => projectOfferingId(project) === course.offeringId)}
                  projectsReady={Boolean(projects) && !projectError} onSave={saveProject} />}
                <div className="panel-body">
                  <Link className="btn btn-secondary btn-sm" to={'/teaching/jta?course=' + encodeURIComponent(course.offeringId)}>
                    JTA recruitment
                  </Link>
                </div>
              </details>
            ))}
          </PaginatedList>
        )}
    </div>
  )
}
