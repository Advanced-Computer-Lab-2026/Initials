import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { searchStudents } from './studentSearchApi.js'
import StudentTable from '../student-workflow/StudentTable.jsx'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Notice, PageHeader } from '../../components/ui'

// The search term is kept in the URL (?q=) so going back from a student's page shows the same results.
function StudentSearch() {
  const [params, setParams] = useSearchParams()
  const initialQuery = params.get('q') ?? ''
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState(null)
  const [searchedFor, setSearchedFor] = useState('')
  const [loading, setLoading] = useState(Boolean(initialQuery.trim()))
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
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

  function handleSubmit(event) {
    event.preventDefault()
    const term = query.trim()
    if (!term) {
      setHint('Type a student ID, name or GUC email to search.')
      return
    }
    setHint('')
    setLoading(true)
    setError('')
    if (term === initialQuery) setRefresh((value) => value + 1)
    else setParams({ q: term }, { replace: true })
  }

  return (
    <div className="page">
      <PageHeader title="Find a student" description="Search by student ID, full name or GUC email, then select a student to open their page." />

      <form className="toolbar" onSubmit={handleSubmit} role="search">
        <label className="search-field">
          <Icon name="search" />
          <input type="search" placeholder="58-1001, Omar Hassan or omar.hassan@student.guc.edu.eg" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Student ID, full name or GUC email" autoFocus />
        </label>
        <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Searching…' : 'Search'}</button>
      </form>

      {hint && <Notice>{hint}</Notice>}
      {error && <ErrorNotice error={error} title="The search could not be completed" onRetry={() => setRefresh((value) => value + 1)} />}

      {results && !error && (
        results.length === 0 ? (
          <EmptyState title={`No students match “${searchedFor}”`}>Check the spelling, or search by student ID instead.</EmptyState>
        ) : (
          <>
            <StudentTable students={results} />
            <p className="count-note" role="status">{results.length} {results.length === 1 ? 'student' : 'students'} found for “{searchedFor}”</p>
          </>
        )
      )}
    </div>
  )
}

export default StudentSearch
