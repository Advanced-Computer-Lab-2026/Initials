import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { fetchScheduleHistory } from './scheduleHistoryApi.js'
import ScheduleHistoryTable from './ScheduleHistoryTable.jsx'
import FilterBar from '../../components/FilterBar'
import { isCompleteDate } from '../../components/dateInput.js'
import { detailsUrl } from '../student-workflow/studentFormat.js'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'

const PAGE_SIZE = 25
const SEARCH_MAX_LENGTH = 100 // the server refuses longer search text
const SEARCH_DELAY_MS = 300
const ACTIONS = [{ value: 'processed', text: 'Processed' }, { value: 'reopened', text: 'Reopened' }]

// Every time an advising student's schedule was processed or reopened, newest first (req 123),
// filtered by action type and date range (req 124) and searched by student ID or staff name or email (req 125).
// Coordinators and administrators both see it; it is read-only.
// The search, the filters and the page number live in the address (?q=&action=&from=&to=&page=), so a refresh
// or a shared link keeps them. The search and the filters must all match.
function ScheduleHistoryPage() {
  const [result, setResult] = useState({ key: null })
  const [reload, setReload] = useState(0)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''

  // Anything in the address that is not a valid filter value is ignored, so a mistyped link still opens the page.
  const search = params.get('q') ?? ''
  const searchText = search.trim().slice(0, SEARCH_MAX_LENGTH)
  const requestedAction = (params.get('action') ?? '').toLowerCase()
  const action = ACTIONS.some((option) => option.value === requestedAction) ? requestedAction : ''
  const from = isCompleteDate(params.get('from')) ? params.get('from') : ''
  const to = isCompleteDate(params.get('to')) ? params.get('to') : ''
  const requestedPage = Number.parseInt(params.get('page'), 10)
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 ? requestedPage : 1
  const rangeError = from && to && from > to ? 'The “from” date must be on or before the “to” date. Change one of them to see the entries.' : ''

  // The results on screen belong to one exact set of filters and one page. While they differ from what the
  // address asks for, the page is loading, so old results are never shown next to new filters.
  const key = [searchText, action, from, to, page, reload].join('|')
  const loading = !rangeError && result.key !== key

  useEffect(() => {
    if (rangeError) return undefined
    let cancelled = false
    fetchScheduleHistory({ page, pageSize: PAGE_SIZE, action, from, to, q: searchText })
      .then((data) => { if (!cancelled) setResult({ key, data }) })
      .catch((err) => { if (!cancelled) setResult({ key, error: err.message }) })
    return () => { cancelled = true }
  }, [key, rangeError, page, action, from, to, searchText])

  // Changing the search or a filter always goes back to page 1.
  function changeFilter(name, value) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value === '') next.delete(name); else next.set(name, value)
      next.delete('page')
      return next
    }, { replace: true })
  }
  const reset = () => setParams({}, { replace: true })
  function goToPage(number) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (number === 1) next.delete('page'); else next.set('page', number)
      return next
    }, { replace: true })
  }

  const fields = [
    { key: 'action', label: 'Action type', all: 'All actions', value: action, options: ACTIONS },
    { key: 'from', label: 'From date', type: 'date', value: from, max: to || undefined },
    { key: 'to', label: 'To date', type: 'date', value: to, min: from || undefined },
  ]
  const filtered = Boolean(searchText || action || from || to)
  const { data, error } = result
  // The details page offers a link back to this page, with the same filters and page number.
  const openStudent = (id) => navigate(detailsUrl(id, base), { state: { returnTo: location.pathname + location.search } })
  const firstShown = data ? (data.page - 1) * data.pageSize + 1 : 0
  const lastShown = data ? firstShown + data.entries.length - 1 : 0

  let content
  if (rangeError) {
    content = <Notice tone="error" title="Check the date range">{rangeError}</Notice>
  } else if (loading) {
    content = <Loading label="Loading schedule history…" />
  } else if (error) {
    content = <ErrorNotice error={error} title="The schedule history could not be loaded" onRetry={() => setReload((value) => value + 1)} />
  } else if (data.total === 0) {
    content = filtered ? (
      <EmptyState title="No entries match these filters" action={<button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Reset the filters</button>}>
        Try a different search, action type or date range.
      </EmptyState>
    ) : (
      <EmptyState title="No history yet">Entries appear here when an advising student's schedule is processed or reopened.</EmptyState>
    )
  } else if (data.entries.length === 0) {
    content = (
      <EmptyState title="That page is empty" action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => goToPage(data.totalPages)}>Go to the last page</button>}>
        The history has {data.totalPages} {data.totalPages === 1 ? 'page' : 'pages'}.
      </EmptyState>
    )
  } else {
    content = (
      <>
        <ScheduleHistoryTable entries={data.entries} onOpenStudent={openStudent} />
        <div className="toolbar">
          <button type="button" className="btn btn-secondary" disabled={data.page <= 1} onClick={() => goToPage(data.page - 1)}>Previous</button>
          <span className="count-note" role="status">Showing {firstShown}–{lastShown} of {data.total} {filtered ? 'matching ' : ''}entries · Page {data.page} of {data.totalPages}</span>
          <button type="button" className="btn btn-secondary" disabled={data.page >= data.totalPages} onClick={() => goToPage(data.page + 1)}>Next</button>
        </div>
      </>
    )
  }

  return (
    <div className="page">
      <PageHeader title="Schedule history" description="Every time an advising student's schedule was processed or reopened, newest first. Select a row to open the student." />

      <FilterBar
        search={search}
        onSearch={(value) => changeFilter('q', value)}
        placeholder="Search by student ID, staff name or email"
        searchLabel="Search the schedule history"
        searchDelay={SEARCH_DELAY_MS}
        searchChip
        searchMaxLength={SEARCH_MAX_LENGTH}
        fields={fields}
        emptyValue=""
        onChange={changeFilter}
        onClear={reset}
        clearLabel="Reset"
      />

      {content}
    </div>
  )
}

export default ScheduleHistoryPage
