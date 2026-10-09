import { useEffect, useState } from 'react'
import api from '../api/axios'
import DataTable from '../components/DataTable'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' }
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const byDayThenTime = (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime)

// For instructors and teaching assistants: the courses they are on and the sessions they teach.
export default function MyCourses() {
  const [courses, setCourses] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/teaching/me', { signal: controller.signal })
      .then(({ data }) => { setCourses(data.courses || []); setError('') })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
    return () => controller.abort()
  }, [reload])

  return (
    <div className="page">
      <PageHeader title="My courses" description="The course offerings you are on, and the sessions you teach in each. An administrator assigns these on the Course offerings page." />

      {error ? <ErrorNotice error={error} title="Your courses could not be loaded" onRetry={() => { setCourses(null); setReload((value) => value + 1) }} />
        : !courses ? <Loading label="Loading your courses…" />
        : courses.length === 0 ? (
          <EmptyState title="No courses yet">You’ll see a course here once an administrator adds you to its teaching team.</EmptyState>
        ) : (
          <div className="stack">
            {courses.map((course) => (
              <section className="panel" key={course.offeringId} aria-labelledby={`course-${course.offeringId}`}>
                <div className="panel-header">
                  <div>
                    <h2 id={`course-${course.offeringId}`}>{course.courseCode} · {course.courseName}</h2>
                    <p>{[course.term, course.creditHours != null && `${course.creditHours} credit hours`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Badge tone={course.isPublished ? 'success' : 'neutral'}>{course.isPublished ? 'Published' : 'Draft'}</Badge>
                </div>
                {course.sessions.length === 0 ? (
                  <EmptyState boxed={false} title="No sessions assigned to you yet">You’re on this course’s teaching team, but none of its sessions has your name on it.</EmptyState>
                ) : (
                  <DataTable flush>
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
              </section>
            ))}
          </div>
        )}
    </div>
  )
}
