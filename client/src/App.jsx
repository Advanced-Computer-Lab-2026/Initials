import { useEffect, useState } from 'react'
import './App.css'

function formatUpdatedAt(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function App() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadStudents() {
      try {
        const response = await fetch('/api/advisor/students', {
          signal: controller.signal,
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.message || 'Could not load advising students.')
        }
        setStudents(data.students || [])
      } catch (loadError) {
        if (loadError.name !== 'AbortError') setError(loadError.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadStudents()
    return () => controller.abort()
  }, [])

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="GUC Advising home">
          <span className="brand-mark">G</span>
          <span>GUC <b>Advising</b></span>
        </a>
        <div className="topbar-context">
          <span className="role-dot" /> Advisor workspace
        </div>
      </header>

      <section className="content">
        <div className="eyebrow">STUDENT MANAGEMENT</div>
        <div className="page-heading">
          <div>
            <h1>Advising students</h1>
            <p className="subtitle">View advising progress across all students.</p>
          </div>
          {!loading && !error && (
            <div className="student-count">
              <strong>{students.length}</strong> {students.length === 1 ? 'student' : 'students'}
            </div>
          )}
        </div>

        <section className="list-card" aria-label="Advising students">
          {loading ? (
            <div className="message-state" role="status">
              <span className="spinner" /> Loading students…
            </div>
          ) : error ? (
            <div className="message-state error-state" role="alert">
              <strong>Student list unavailable</strong>
              <span>{error}</span>
            </div>
          ) : students.length === 0 ? (
            <div className="message-state empty-state">
              <div className="empty-icon" aria-hidden="true">◎</div>
              <strong>No advising students yet</strong>
              <span>Students will appear here when they are added to the advising system.</span>
            </div>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Major</th>
                    <th scope="col">Assigned advisor</th>
                    <th scope="col">Workflow status</th>
                    <th scope="col">Blocking step</th>
                    <th scope="col">Last updated</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student._id || student.studentId}>
                      <td>
                        <div className="student-name">{student.fullName}</div>
                        <div className="student-meta">
                          <span>{student.studentId}</span>
                          <span>{student.email}</span>
                        </div>
                      </td>
                      <td>{student.major || '—'}</td>
                      <td>
                        {student.assignedAdvisor?.fullName ? (
                          <>
                            <div className="advisor-name">{student.assignedAdvisor.fullName}</div>
                            {student.assignedAdvisor.email && (
                              <div className="muted-text">{student.assignedAdvisor.email}</div>
                            )}
                          </>
                        ) : <span className="muted-text">Unassigned</span>}
                      </td>
                      <td><span className="status-pill">{student.workflowStatus}</span></td>
                      <td>{student.blockingStep || <span className="muted-text">None</span>}</td>
                      <td className="date-cell">{formatUpdatedAt(student.workflowUpdatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <p className="list-note">Advisors can view all advising students, including those assigned to other advisors.</p>
      </section>
    </main>
  )
}

export default App
