import { useEffect, useState } from 'react'
import { searchStudents } from './studentSearchApi.js'
import StudentTable from '../student-workflow/StudentTable.jsx'
import '../student-workflow/studentWorkflow.css'
import './studentSearch.css'

// The search term is kept in the URL (?q=) so going back from a student's details shows the same results.
const initialQuery = new URLSearchParams(window.location.search).get('q') ?? ''

function StudentSearch() {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState(null)
  const [searchedFor, setSearchedFor] = useState('')
  const [loading, setLoading] = useState(Boolean(initialQuery.trim()))
  const [error, setError] = useState('')

  function loadResults(term) {
    return searchStudents(term)
      .then((data) => {
        setResults(data)
        setSearchedFor(term)
        window.history.replaceState(null, '', `?${new URLSearchParams({ q: term })}`)
      })
      .catch((err) => {
        setError(err.message)
        setResults(null)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    const term = initialQuery.trim()
    if (term) loadResults(term)
  }, [])

  function handleSubmit(e) {
    e.preventDefault()
    const term = query.trim()
    if (!term) {
      setError('Enter a student ID, full name or GUC email')
      return
    }
    setLoading(true)
    setError('')
    loadResults(term)
  }

  return (
    <main className="sw-page">
      <header className="sw-header">
        <h1>Search GUC Students</h1>
        <p>Find a student by student ID, full name or GUC email. Select a student to open their details.</p>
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
          <StudentTable students={results} emptyMessage="No students match this search." />
        </>
      )}
    </main>
  )
}

export default StudentSearch
