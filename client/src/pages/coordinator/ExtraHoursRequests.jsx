import DataTable from '../../components/DataTable'
import Pagination from '../../components/Pagination'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import ExtraHoursDetails from '../../components/extraHours/ExtraHoursDetails'
import FilterBar from '../../components/FilterBar'
import { StudentCell } from '../../components/staff-records/RecordControls'
import { Notice, PageHeader } from '../../components/ui'
import { DecisionBadge, SettlementBadge, StateMessage } from '../../components/extraHours/ExtraHoursUi'
import { DECISIONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, apiErrorMessage, formatDate, formatEGP, optionLabel, statusLabel } from '../../components/extraHours/extraHoursFormat'

const FILTER_KEYS = ['advisor', 'decision', 'settlementOption', 'settlementStatus']
const URL_KEYS = ['studentId', ...FILTER_KEYS, 'page']
const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/

export default function ExtraHoursRequests() {
  const { user } = useAuth()
  const isCoordinator = user?.role === 'coordinator'
  const [searchParams, setSearchParams] = useSearchParams()
  const queryString = searchParams.toString()

  const [pageSize, setPageSize] = useState(10)
  const [result, setResult] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = `${queryString}#${pageSize}#${reloadKey}`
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
    const key = `${queryString}#${pageSize}#${reloadKey}`

    const current = new URLSearchParams(queryString)
    const params = { limit: pageSize }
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
  }, [queryString, pageSize, reloadKey, isCoordinator])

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
  if (selected) return <div className="page oversight-page staff-records">
    {notice && <Notice tone="success">{notice}</Notice>}
    <ExtraHoursDetails request={selected} canDecide onClose={closeDetails} onDecided={handleDecided} onConflict={handleConflict} />
  </div>
  const total = result?.total ?? 0
  const page = result?.page ?? 1
  const advisorOptions = advisors.map(a => ({ value: String(a.id), text: a.fullName || a.email }))
  if (values.advisor && !advisorOptions.some(option => option.value === values.advisor)) {
    advisorOptions.push({ value: values.advisor, text: 'Selected advisor' })
  }
  const fields = [
    { key: 'advisor', label: 'Advisor', all: advisorsStatus === 'loading' ? 'Loading advisors…' : 'All advisors', options: advisorOptions },
    { key: 'decision', label: 'Decision', all: 'All decisions', options: DECISIONS.map(value => ({ value, text: value })) },
    { key: 'settlementOption', label: 'Settlement option', all: 'All options', options: SETTLEMENT_OPTIONS.map(value => ({ value, text: optionLabel(value) })) },
    { key: 'settlementStatus', label: 'Payment status', all: 'All statuses', options: SETTLEMENT_STATUSES.map(value => ({ value, text: statusLabel(value) })) },
  ].map(field => ({ ...field, value: values[field.key] }))

  return (
    <div className="page oversight-page staff-records">
      <PageHeader title="Extra-hours requests" description="Select a request to review the hours, cost and payment status." />
      <FilterBar search={studentId} fields={fields} onChange={(key, value) => updateParams({ [key]: value })} onClear={clearAll} toolbarContent={
        <form className="staff-search" onSubmit={handleSearch}>
            <input
              aria-label="Student ID"
              value={studentIdInput}
              onChange={(e) => setStudentIdInput(e.target.value)}
              placeholder="Student ID (e.g. 64-12345)"
              type="search"
              aria-invalid={Boolean(studentIdError)}
              aria-describedby={studentIdError ? 'student-id-error' : undefined}
            />
          <button type="submit" className="btn btn-primary">
            Search
          </button>
        </form>
      } />
      {studentIdError && <p id="student-id-error" role="alert" className="text-danger">{studentIdError}</p>}
      {advisorsStatus === 'error' && <Notice tone="error">The advisor filter could not be loaded.</Notice>}

      {notice && (
        <Notice tone="success">{notice}</Notice>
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
          <p className="staff-count" aria-live="polite">
            {total} {total === 1 ? 'request matches' : 'requests match'}
            {anyFilter ? ' these filters' : ''}
          </p>

          <DataTable layout="list" paginate={false}>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Requested hours</th>
                  <th>Decision</th>
                  <th>Payment</th>
                </tr>
              </thead>
              <tbody>
                {result.requests.map((request) => (
                  <tr key={request.id} className="is-clickable" onClick={() => setSelectedId(request.id)}>
                    <StudentCell student={request.student} label={`Open extra-hours request for ${request.student?.studentId}`} onOpen={() => setSelectedId(request.id)} />
                    <td><strong>{request.totalHours} h</strong><span className="cell-sub">{formatEGP(request.totalCost)}</span></td>
                    <td><DecisionBadge decision={request.decision} /><span className="cell-sub">{formatDate(request.createdAt)}</span></td>
                    <td><SettlementBadge status={request.settlementStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </DataTable>

          <Pagination page={page} pageSize={pageSize} totalItems={total} onPageChange={value => updateParams({ page: String(value) })} onPageSizeChange={size => { setPageSize(size); updateParams({ page: "1" }) }} noun="requests" />
        </>
      )}


    </div>
  )
}
