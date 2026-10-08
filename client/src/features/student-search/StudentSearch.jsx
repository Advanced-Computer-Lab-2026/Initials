import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { searchStudents } from './studentSearchApi.js'
import StudentTable from '../student-workflow/StudentTable.jsx'
import '../student-workflow/studentWorkflow.css'
import './studentSearch.css'

// The search term is kept in the URL (?q=) so going back from a student's details shows the same results.

function StudentSearch() {
  const [params, setParams] = useSearchParams()
  const initialQuery = params.get('q') ?? ''
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState(null)
  const [searchedFor, setSearchedFor] = useState('')
  const [loading, setLoading] = useState(Boolean(initialQuery.trim()))
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function loadResults() {
      await Promise.resolve()
      if (cancelled) return
      const term = initialQuery.trim()
      setQuery(initialQuery); setError(''); setResults(null)
      if (!term) { setLoading(false); return }
      setLoading(true)
      try {
        const data = await searchStudents(term)
        if (!cancelled) { setResults(data); setSearchedFor(term) }
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadResults()
    return () => { cancelled = true }
  }, [initialQuery, refresh])

  function handleSubmit(e) {
    e.preventDefault()
    const term = query.trim()
    if (!term) {
      setError('Enter a student ID, full name or GUC email')
      return
    }
    setLoading(true)
    setError('')
    if (term === initialQuery) setRefresh((value) => value + 1)
    else setParams({ q: term }, { replace: true })
  }

  return (
    <section className="sw-page">
      <header className="sw-header">
        <p className="portal-eyebrow">STUDENT MANAGEMENT</p>
        <h1>Student search</h1>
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
    </section>
  )
}

export default StudentSearch
