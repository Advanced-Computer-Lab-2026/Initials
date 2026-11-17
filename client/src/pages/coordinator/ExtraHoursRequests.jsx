// Reqs 85, 86, 87: the coordinator's extra-hours list. Search by student ID, filter, page
// through results, open a request and approve or reject it. Search, filters and page live in
// the URL, so a filtered view survives a refresh and can be shared.
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import ExtraHoursFilters from '../../components/extraHours/ExtraHoursFilters'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import {
  apiErrorMessage,
  disabledStyle,
  formatDate,
  formatEGP,
  styles,
} from '../../components/extraHours/extraHoursFormat'

const FILTER_KEYS = ['advisor', 'decision', 'settlementOption', 'settlementStatus']
const URL_KEYS = ['studentId', ...FILTER_KEYS, 'page']
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/
const PAGE_SIZE = 20

export default function ExtraHoursRequests() {
  const { user } = useAuth()
  const isCoordinator = user?.role === 'coordinator'
  const [searchParams, setSearchParams] = useSearchParams()
  const queryString = searchParams.toString()

  const [result, setResult] = useState(null) // { requests, total, page, totalPages }
  const [reloadKey, setReloadKey] = useState(0)
  // Which query finished loading last, and its error. While it differs from the current
  // query (URL + reload counter) the page is loading.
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

  // Back/forward buttons change the URL, so keep the search box in step with it
  // (React's "adjust state while rendering" pattern, instead of an effect).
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

    // Only known, non-empty keys are sent; the server rejects anything else with 400.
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

  // Any change other than the page number sends the coordinator back to page 1.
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
      <div style={styles.page}>
        <StateMessage tone="error" title="This page is only for coordinators." />
      </div>
    )
  }

  const selected = result?.requests.find((r) => String(r.id) === String(selectedId)) ?? null
  const total = result?.total ?? 0
  const page = result?.page ?? 1
  const totalPages = result?.totalPages ?? 0

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>Extra-hours requests</h1>
      <p style={styles.subtitle}>Search by student ID, filter the list, and approve or reject pending requests.</p>

      <div style={{ ...styles.card, display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 16 }}>
        <form onSubmit={handleSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
          <label style={{ ...styles.label, flex: '1 1 220px' }}>
            Student ID
            <input
              style={styles.input}
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder="e.g. 64-12345"
              inputMode="numeric"
              aria-invalid={Boolean(studentIdError)}
              aria-describedby={studentIdError ? 'student-id-error' : undefined}
            />
          </label>
          <button type="submit" style={styles.primaryButton}>
            Search
          </button>
          {studentIdError && (
            <span id="student-id-error" role="alert" style={{ ...styles.errorText, flexBasis: '100%', fontSize: 14 }}>
              {studentIdError}
            </span>
          )}
        </form>

        <ExtraHoursFilters
          values={values}
          advisors={advisors}
          advisorsStatus={advisorsStatus}
          onChange={(key, value) => updateParams({ [key]: value })}
          onClear={clearAll}
          canClear={anyFilter}
        />
      </div>

      {notice && (
        <p role="status" style={{ ...styles.card, margin: '0 0 16px', borderColor: 'var(--accent)' }}>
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
              <button type="button" style={styles.secondaryButton} onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
              {anyFilter && (
                <button type="button" style={styles.secondaryButton} onClick={clearAll}>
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
              <button type="button" style={styles.secondaryButton} onClick={clearAll}>
                Clear filters
              </button>
            )
          }
        />
      )}

      {status === 'ready' && total > 0 && (
        <>
          <p style={{ ...styles.muted, margin: '0 0 8px' }} aria-live="polite">
            {total} {total === 1 ? 'request matches' : 'requests match'}
            {anyFilter ? ' these filters' : ''}
          </p>

          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {result.requests.map((request) => (
              <li
                key={request.id}
                style={{ ...styles.card, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}
              >
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <strong style={{ display: 'block', overflowWrap: 'anywhere' }}>
                    {request.student?.fullName || 'Unknown student'}
                    {request.student?.studentId ? ` (${request.student.studentId})` : ''}
                  </strong>
                  <span style={{ ...styles.muted, fontSize: 14 }}>
                    Advisor: {request.advisor?.fullName || request.advisor?.email || '—'} · {request.totalHours} hours ·{' '}
                    {formatEGP(request.totalCost)} · Submitted {formatDate(request.createdAt)}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <DecisionBadge decision={request.decision} />
                  <SettlementBadge status={request.settlementStatus} />
                </div>
                <button type="button" style={styles.secondaryButton} onClick={() => setSelectedId(request.id)}>
                  View details
                </button>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <nav
              aria-label="Pages"
              style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}
            >
              <button
                type="button"
                style={{ ...styles.secondaryButton, ...(page <= 1 ? disabledStyle : {}) }}
                disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                style={{ ...styles.secondaryButton, ...(page >= totalPages ? disabledStyle : {}) }}
                disabled={page >= totalPages}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                Next
              </button>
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
