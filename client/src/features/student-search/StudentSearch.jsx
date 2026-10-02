import { useState } from 'react'
import { searchStudents } from './studentSearchApi.js'
import '../student-workflow/studentWorkflow.css'
import './studentSearch.css'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function StudentSearch() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [searchedFor, setSearchedFor] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    const term = query.trim()
    if (!term) {
      setError('Enter a student ID, full name or GUC email')
      return
    }

    setLoading(true)
    setError('')
    try {
      setResults(await searchStudents(term))
      setSearchedFor(term)
    } catch (err) {
      setError(err.message)
      setResults(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="sw-page">
      <header className="sw-header">
        <h1>Search GUC Students</h1>
        <p>Find a student by student ID, full name or GUC email.</p>
      </header>

      <form className="sw-filters" onSubmit={handleSubmit} role="search">
        <input
          type="search"
          placeholder="e.g. 58-1001, Omar Hassan or omar.hassan@student.guc.edu.eg"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Student ID, full name or GUC email"
          autoFocus
        />
        <button type="submit" className="ss-button" disabled={loading}>
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {error && <p className="sw-message sw-error">{error}</p>}

      {results && !error && (
        <>
          <p className="sw-count">
            {results.length} {results.length === 1 ? 'student' : 'students'} found for “{searchedFor}”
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
                {results.map((s) => (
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
                {results.length === 0 && (
                  <tr>
                    <td colSpan={10} className="sw-empty">No students match this search.</td>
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

export default StudentSearch
