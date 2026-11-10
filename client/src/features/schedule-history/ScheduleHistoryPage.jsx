import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { fetchScheduleHistory } from './scheduleHistoryApi.js'
import ScheduleHistoryTable from './ScheduleHistoryTable.jsx'
import { detailsUrl } from '../student-workflow/studentFormat.js'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'

const PAGE_SIZE = 25

// Every time an advising student's schedule was processed or reopened, newest first (req 123).
// Coordinators and administrators both see it; it is read-only.
function ScheduleHistoryPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const requested = Number.parseInt(params.get('page'), 10)
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1

  useEffect(() => {
    let cancelled = false
    fetchScheduleHistory({ page, pageSize: PAGE_SIZE })
      .then((result) => { if (!cancelled) { setData(result); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [page, reload])

  function goToPage(next) {
    setLoading(true)
    setParams(next === 1 ? {} : { page: next }, { replace: true })
  }

  // The details page offers a link back to this page, on the same page number.
  const openStudent = (id) => navigate(detailsUrl(id, base), { state: { returnTo: location.pathname + location.search } })
  const firstShown = data ? (data.page - 1) * data.pageSize + 1 : 0
  const lastShown = data ? firstShown + data.entries.length - 1 : 0

  return (
    <div className="page">
      <PageHeader title="Schedule history" description="Every time an advising student's schedule was processed or reopened, newest first. Select a row to open the student." />

      {loading ? <Loading label="Loading schedule history…" />
        : error ? <ErrorNotice error={error} title="The schedule history could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : data.total === 0 ? (
          <EmptyState title="No history yet">Entries appear here when an advising student's schedule is processed or reopened.</EmptyState>
        ) : data.entries.length === 0 ? (
          <EmptyState title="That page is empty" action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => goToPage(data.totalPages)}>Go to the last page</button>}>
            The history has {data.totalPages} {data.totalPages === 1 ? 'page' : 'pages'}.
          </EmptyState>
        ) : (
          <>
            <ScheduleHistoryTable entries={data.entries} onOpenStudent={openStudent} />
            <div className="toolbar">
              <button type="button" className="btn btn-secondary" disabled={data.page <= 1} onClick={() => goToPage(data.page - 1)}>Previous</button>
              <span className="count-note" role="status">Showing {firstShown}–{lastShown} of {data.total} entries · Page {data.page} of {data.totalPages}</span>
              <button type="button" className="btn btn-secondary" disabled={data.page >= data.totalPages} onClick={() => goToPage(data.page + 1)}>Next</button>
            </div>
          </>
        )}
    </div>
  )
}

export default ScheduleHistoryPage
