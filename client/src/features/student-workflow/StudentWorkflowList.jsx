import { useEffect, useMemo, useState } from 'react'
import { fetchStudentWorkflowStatuses } from './studentWorkflowApi.js'
import './studentWorkflow.css'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function StudentWorkflowList() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState('All')
  const [status, setStatus] = useState('All')

  useEffect(() => {
    fetchStudentWorkflowStatuses()
      .then(setStudents)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const statusOptions = useMemo(() => {
    const rows = type === 'All' ? students : students.filter((s) => s.studentType === type)
    return [...new Set(rows.map((s) => s.workflowStatus ?? 'No schedule yet'))].sort()
  }, [students, type])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return students.filter((s) => {
      if (type !== 'All' && s.studentType !== type) return false
      if (status !== 'All' && (s.workflowStatus ?? 'No schedule yet') !== status) return false
      if (!term) return true
      return [s.fullName, s.gucEmail, s.studentId].some((v) => v.toLowerCase().includes(term))
    })
  }, [students, search, type, status])

  function handleTypeChange(e) {
    setType(e.target.value)
    setStatus('All')
  }

  return (
    <main className="sw-page">
      <header className="sw-header">
        <h1>Student Scheduling Workflow</h1>
        <p>All GUC students and where each one is in the scheduling workflow.</p>
      </header>

      <div className="sw-filters">
        <input
          type="search"
          placeholder="Search name, email or ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search students"
        />
        <select value={type} onChange={handleTypeChange} aria-label="Student type">
          <option value="All">All types</option>
          <option value="Normal">Normal</option>
          <option value="Advising">Advising</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Workflow status">
          <option value="All">All statuses</option>
          {statusOptions.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading && <p className="sw-message">Loading students…</p>}
      {error && <p className="sw-message sw-error">Could not load students: {error}</p>}

      {!loading && !error && (
        <>
          <p className="sw-count">
            Showing {visible.length} of {students.length} students
          </p>
          <div className="sw-table-wrap">
            <table className="sw-table">
              <thead>
                <tr>
                  <th>Full name</th>
                  <th>GUC email</th>
                  <th>Student ID</th>
                  <th>Type</th>
                  <th>Major</th>
                  <th>Semester</th>
                  <th>Advisor</th>
                  <th>Workflow status</th>
                  <th>Blocking step</th>
                  <th>Last update</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((s) => (
                  <tr key={s.id}>
                    <td>{s.fullName}</td>
                    <td>{s.gucEmail}</td>
                    <td>{s.studentId}</td>
                    <td>{s.studentType}</td>
                    <td>{s.major}</td>
                    <td>{s.currentSemester}</td>
                    <td>{s.advisor?.name ?? '—'}</td>
                    <td>
                      <span className="sw-status">{s.workflowStatus ?? 'No schedule yet'}</span>
                    </td>
                    <td>{s.blockingStep ?? '—'}</td>
                    <td>{s.lastUpdatedAt ? dateFormat.format(new Date(s.lastUpdatedAt)) : '—'}</td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={10} className="sw-empty">No students match these filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}

export default StudentWorkflowList
