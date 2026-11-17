import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import ExtraHoursFilters from '../../components/extraHours/ExtraHoursFilters'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { apiErrorMessage, formatDate, formatEGP } from '../../components/extraHours/extraHoursFormat'

const FILTER_KEYS = ['advisor', 'decision', 'settlementOption', 'settlementStatus']
const URL_KEYS = ['studentId', ...FILTER_KEYS, 'page']
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/
const PAGE_SIZE = 20

export default function ExtraHoursRequests() {
  const { user } = useAuth()
  const isCoordinator = user?.role === 'coordinator'
  const [searchParams, setSearchParams] = useSearchParams()
  const queryString = searchParams.toString()

  const [result, setResult] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = `${queryString}#${reloadKey}`
  const [loaded, setLoaded] = useState({ key: null, error: '' })
  const status = loaded.key !== requestKey ? 'loading' : loaded.error ? 'error' : 'ready'
  const error = loaded.error
  const [advisors, setAdvisors] = useState([])
  const [advisorsStatus, setAdvisorsStatus] = useState('loading')
  const [selectedId, setSelectedId] = useState(null)
  const [notice, setNotice] = useState('')
  const [studentIdInput, setStudentIdInput] = useState(searchParams.get('studentId') ?? '')
  const [studentIdError, setStudentIdError] = useState('')

  const values = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? '']))
  const studentId = searchParams.get('studentId') ?? ''
  const anyFilter = Boolean(studentId) || FILTER_KEYS.some((key) => values[key])

  const [syncedStudentId, setSyncedStudentId] = useState(studentId)
  if (syncedStudentId !== studentId) {
    setSyncedStudentId(studentId)
    setStudentIdInput(studentId)
  }

  useEffect(() => {
    if (!isCoordinator) return undefined
    let cancelled = false
    api
      .get('/extra-hours/advisors')
      .then(({ data }) => {
        if (cancelled) return
        setAdvisors(data.advisors ?? [])
        setAdvisorsStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setAdvisorsStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [isCoordinator])

  useEffect(() => {
    if (!isCoordinator) return undefined
    let cancelled = false
    const key = `${queryString}#${reloadKey}`

    const current = new URLSearchParams(queryString)
    const params = { limit: PAGE_SIZE }
    for (const key of URL_KEYS) {
      const value = current.get(key)
      if (value) params[key] = value
    }

    api
      .get('/extra-hours', { params })
      .then(({ data }) => {
        if (cancelled) return
        setResult(data)
        setLoaded({ key, error: '' })
      })
      .catch((err) => {
        if (cancelled) return
        setLoaded({ key, error: apiErrorMessage(err, 'Could not load extra-hours requests.') })
      })
    return () => {
      cancelled = true
    }
  }, [queryString, reloadKey, isCoordinator])

  function updateParams(changes) {
    const next = new URLSearchParams(searchParams)
    if (!('page' in changes)) next.delete('page')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setNotice('')
    setSearchParams(next)
  }

  function handleSearch(event) {
    event.preventDefault()
    const trimmed = studentIdInput.trim()
    if (trimmed && !STUDENT_ID_PATTERN.test(trimmed)) {
      setStudentIdError('Student ID must look like 64-12345.')
      return
    }
    setStudentIdError('')
    updateParams({ studentId: trimmed })
  }

  function clearAll() {
    setStudentIdInput('')
    setStudentIdError('')
    setNotice('')
    setSearchParams(new URLSearchParams())
  }

  const handleDecided = useCallback((updated, message) => {
    setResult((previous) =>
      previous
        ? { ...previous, requests: previous.requests.map((r) => (String(r.id) === String(updated.id) ? updated : r)) }
        : previous
    )
    setNotice(message || `Request ${String(updated.decision).toLowerCase()}.`)
  }, [])

  const handleConflict = useCallback(() => setReloadKey((key) => key + 1), [])
  const closeDetails = useCallback(() => setSelectedId(null), [])

  if (!isCoordinator) {
    return (
      <div className="page">
        <StateMessage tone="error" title="This page is only for coordinators." />
      </div>
    )
  }

  const selected = result?.requests.find((r) => String(r.id) === String(selectedId)) ?? null
  const total = result?.total ?? 0
  const page = result?.page ?? 1
  const totalPages = result?.totalPages ?? 0

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Extra-hours requests</h1>
          <p>Open a pending request to approve or reject it.</p>
        </div>
      </header>

      <div className="eh-card" style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
        <form onSubmit={handleSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '1 1 220px' }}>
            Student ID
            <input
              
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder="e.g. 64-12345"
              type="search"
              aria-invalid={Boolean(studentIdError)}
              aria-describedby={studentIdError ? 'student-id-error' : undefined}
            />
          </label>
          <button type="submit" className="btn btn-primary">
            Search
          </button>
          {studentIdError && (
            <span id="student-id-error" role="alert" className="text-danger" style={{ flexBasis: '100%', fontSize: 14 }}>
              {studentIdError}
            </span>
          )}
        </form>

        <details className="task-disclosure">
          <summary>Request filters{Object.values(values).some(Boolean) ? ' (active)' : ''}</summary>
          <ExtraHoursFilters
          values={values}
          advisors={advisors}
          advisorsStatus={advisorsStatus}
          onChange={(key, value) => updateParams({ [key]: value })}
          onClear={clearAll}
          canClear={anyFilter}
          />
        </details>
      </div>

      {notice && (
        <p role="status" className="eh-card" style={{ margin: '0 0 16px', borderColor: 'var(--accent)' }}>
          {notice}
        </p>
      )}

      {status === 'loading' && <StateMessage title="Loading requests…" />}

      {status === 'error' && (
        <StateMessage
          tone="error"
          title={error}
          action={
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
              {anyFilter && (
                <button type="button" className="btn btn-secondary" onClick={clearAll}>
                  Clear filters
                </button>
              )}
            </div>
          }
        />
      )}

      {status === 'ready' && total === 0 && (
        <StateMessage
          title={anyFilter ? 'No requests match these filters' : 'There are no extra-hours requests yet'}
          action={
            anyFilter && (
              <button type="button" className="btn btn-secondary" onClick={clearAll}>
                Clear filters
              </button>
            )
          }
        />
      )}

      {status === 'ready' && total > 0 && (
        <>
          <p className="muted" style={{ margin: '0 0 8px' }} aria-live="polite">
            {total} {total === 1 ? 'request matches' : 'requests match'}
            {anyFilter ? ' these filters' : ''}
          </p>

          <div className="table-wrap">
            <table className="data-table">
              <caption>Extra-hours requests</caption>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Advisor</th>
                  <th className="num">Hours</th>
                  <th className="num">Cost</th>
                  <th>Submitted</th>
                  <th>Decision</th>
                  <th>Payment</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {result.requests.map((request) => (
                  <tr key={request.id}>
                    <td>
                      <span className="cell-title">{request.student?.fullName || 'Unknown student'}</span>
                      {request.student?.studentId && <span className="cell-sub">{request.student.studentId}</span>}
                    </td>
                    <td>{request.advisor?.fullName || request.advisor?.email || '—'}</td>
                    <td className="num">{request.totalHours}</td>
                    <td className="num nowrap">{formatEGP(request.totalCost)}</td>
                    <td className="nowrap">{formatDate(request.createdAt)}</td>
                    <td><DecisionBadge decision={request.decision} /></td>
                    <td><SettlementBadge status={request.settlementStatus} /></td>
                    <td>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedId(request.id)}>
                        {request.decision === 'Pending' ? 'Review' : 'View details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Request pages" className="pagination">
              <p className="count-note">Page {page} of {totalPages}</p>
              <div className="pagination-controls">
                <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => updateParams({ page: String(page - 1) })}>
                  Previous
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
                  Next
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {selected && (
        <ExtraHoursDetails
          request={selected}
          canDecide
          onClose={closeDetails}
          onDecided={handleDecided}
          onConflict={handleConflict}
        />
      )}
    </div>
  )
}
