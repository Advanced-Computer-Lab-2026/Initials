import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import api from '../../api/axios'
import '../student-workflow/StudentCards.css'
import FilterBar from '../../components/FilterBar'
import Pagination from '../../components/Pagination'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import Icon from '../../components/Icon'
import { ReviewPanel } from '../../components/staff-records/RecordControls'
import { formatDate } from '../student-workflow/studentFormat'

const optionLabel = option => ({ wallet: 'Wallet', gateway: 'Sandbox gateway', installment: 'Next installment', 'not selected': 'Not selected' }[option] || option)
const statusLabel = status => ({ unpaid: 'Awaiting payment choice', pending: 'Gateway payment pending', paid: 'Paid', deferred: 'Deferred to next installment', failed: 'Gateway payment failed', cancelled: 'Cancelled', refunded: 'Refunded to wallet' }[status] || status)
const amount = charge => `${(charge.amountMinor / 100).toFixed(2)} ${charge.currency}`
const EMPTY_FILTERS = { date: '', option: '', status: '' }
const csvCell = value => {
  const text = String(value ?? '')
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

export default function ExtraHoursFinancialRecords() {
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const { chargeId } = useParams()
  const { pathname } = useLocation()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    if (chargeId) return
    let active = true
    setRecords(null); setError('')
    const params = new URLSearchParams()
    if (search.trim()) params.set('q', search.trim())
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
    api.get(`/extra-hours/financial-records${params.size ? `?${params}` : ''}`, { feedback: false })
      .then(response => { if (active) setRecords(response.data) })
      .catch(err => { if (active) setError(err.response?.data?.message || err.message) })
    return () => { active = false }
  }, [search, filters, reload, chargeId])

  const fields = [
    { key: 'date', label: 'Date', type: 'date', all: 'Any date', options: [] },
    { key: 'option', label: 'Settlement option', all: 'All options', options: [{ value: 'wallet', text: 'Wallet' }, { value: 'gateway', text: 'Sandbox gateway' }, { value: 'installment', text: 'Next installment' }, { value: 'not selected', text: 'Not selected' }] },
    { key: 'status', label: 'Status', all: 'All statuses', options: [{ value: 'unpaid', text: 'Awaiting payment choice' }, { value: 'pending', text: 'Gateway payment pending' }, { value: 'paid', text: 'Paid' }, { value: 'deferred', text: 'Deferred to next installment' }, { value: 'failed', text: 'Gateway payment failed' }, { value: 'cancelled', text: 'Cancelled' }, { value: 'refunded', text: 'Refunded to wallet' }] },
  ].map(field => ({ ...field, value: filters[field.key] }))
  const query = search.trim().toLowerCase()
  const visibleRecords = records?.filter(record => {
    if (filters.date && new Date(record.date).toISOString().slice(0, 10) !== filters.date) return false
    if (filters.option && record.settlementOption !== filters.option) return false
    if (filters.status && record.status !== filters.status) return false
    if (!query) return true
    return [record.charge.student?.studentId, record.charge.approval?.sourceRequest, record.charge._id, record.reference]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(query))
  })
  useEffect(() => { setPage(1) }, [search, filters])
  const pagedRecords = visibleRecords?.slice((page - 1) * pageSize, page * pageSize)
  const hasCriteria = Boolean(query || Object.values(filters).some(Boolean))
  function exportVisible() {
    const header = ['Student', 'Student ID', 'Student email', 'Request ID', 'Amount', 'Currency', 'Settlement option', 'Reference', 'Status', 'Date', 'Installment', 'Installment due date']
    const rows = visibleRecords.map(record => [
      record.charge.student?.fullName, record.charge.student?.studentId, record.charge.student?.email,
      record.charge.approval?.sourceRequest || '', (record.charge.amountMinor / 100).toFixed(2), record.charge.currency,
      optionLabel(record.settlementOption), record.reference, statusLabel(record.status), new Date(record.date).toISOString(),
      record.deferredCharge?.installment?.label, record.deferredCharge?.installment?.dueAt ? new Date(record.deferredCharge.installment.dueAt).toISOString() : '',
    ])
    const csv = [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'extra-hours-financial-records.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  if (chargeId) return <FinancialRecordDetail key={chargeId} chargeId={chargeId} />

  return <>
    <PageHeader title="Financial records" description="Select a transaction to see its payment details and approved courses."
      actions={<button type="button" className="btn btn-secondary" disabled={!visibleRecords?.length} onClick={exportVisible}><Icon name="download" />Export filtered CSV</button>} />
    <FilterBar search={search} onSearch={setSearch} searchDelay={250} searchChip searchLabel="Search financial records" placeholder="Student ID, request ID or payment reference" fields={fields} onChange={(key, value) => setFilters(current => ({ ...current, [key]: value }))} onClear={() => { setSearch(''); setFilters(EMPTY_FILTERS) }} />
    {visibleRecords?.length > 0 && <p className="staff-count">{visibleRecords.length} {visibleRecords.length === 1 ? 'transaction' : 'transactions'}</p>}
    {records === null && !error && <Loading label="Loading financial records…" />}
    {error && <ErrorNotice title="Financial records could not be loaded" error={error} onRetry={() => setReload(value => value + 1)} />}
    {visibleRecords?.length === 0 && <EmptyState boxed={false} title={hasCriteria ? 'No matching financial records' : 'No extra-hours financial records'}>{hasCriteria ? 'Try a different search or remove a filter.' : 'Payment and deferred-charge records will appear here.'}</EmptyState>}
    {visibleRecords?.length > 0 && <div className="student-records">
      {pagedRecords.map(record => {
        const { charge } = record
        const student = charge.student
        const detailPath = `${pathname.replace(/\/+$/, '')}/${encodeURIComponent(charge._id)}`
        return <article className="student-record" key={charge._id}>
          <header className="transaction-row">
            <div className="student-record__identity">
              <h2 className="student-record__name">
                <Link className="student-record__link" to={detailPath} aria-label={`Open financial record ${charge._id} for ${student?.fullName || student?.email || 'unknown student'}`}>
                  {student?.fullName || student?.email || 'Unknown student'}
                </Link>
              </h2>
              <p className="student-record__email">{student?.studentId}</p>
              <div className="financial-request-reference"><span>Request ID</span><span>{charge.approval?.sourceRequest || 'No linked request'}</span></div>
            </div>
            <dl className="transaction-row__facts">
              <div><dt>Amount</dt><dd>{amount(charge)}</dd></div>
              <div><dt>Payment method</dt><dd>{optionLabel(record.settlementOption)}</dd></div>
              <div><dt>Date</dt><dd>{formatDate(record.date)}</dd></div>
              <div><dt>Payment reference</dt><dd>{record.reference || 'Unassigned'}</dd></div>
            </dl>
            <div className="transaction-row__status"><span>Status</span><Badge tone={record.status === 'paid' ? 'success' : ['failed', 'cancelled'].includes(record.status) ? 'danger' : ['pending', 'unpaid'].includes(record.status) ? 'warning' : 'neutral'}>{statusLabel(record.status)}</Badge></div>
          </header>
        </article>
      })}
    </div>}
    {visibleRecords?.length > 0 && <Pagination page={page} pageSize={pageSize} totalItems={visibleRecords.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} noun="financial records" />}
  </>
}

function FinancialRecordDetail({ chargeId }) {
  const { pathname } = useLocation()
  const listPath = pathname.replace(/\/[^/]+\/?$/, '')
  const [details, setDetails] = useState(null)
  const [detailsError, setDetailsError] = useState('')
  const [reversalReason, setReversalReason] = useState('')
  const [reversalError, setReversalError] = useState('')
  const [reversing, setReversing] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [message, setMessage] = useState('')
  useEffect(() => {
    setDetails(null)
    setDetailsError('')
    const controller = new AbortController()
    api.get(`/extra-hours/financial-records/charge/${chargeId}`, { feedback: false, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setDetails(data) })
      .catch(err => { if (!controller.signal.aborted) setDetailsError(err.response?.data?.message || err.message) })
    return () => controller.abort()
  }, [chargeId, refresh])
  async function reverseSelected() {
    if (!details || reversing) return
    const reason = reversalReason.trim()
    if (reason.length < 3) return setReversalError('Enter a cancellation reason of at least 3 characters.')
    setReversalError(''); setReversing(true)
    try {
      await api.post(`/extra-hours/financial-records/charge/${details.charge._id}/reverse`, { reason })
      setMessage(details.status === 'paid' ? 'Payment refunded to the wallet and extra hours revoked.' : 'Deferral cancelled and extra hours revoked.')
      setReversalReason('')
      setRefresh(value => value + 1)
    } catch (err) {
      setReversalError(err.response?.data?.message || 'The financial record could not be reversed. Please try again.')
    } finally { setReversing(false) }
  }

  const charge = details?.charge
  const student = charge?.student
  const refundable = details?.status === 'paid'
  const canReverse = (refundable || details?.status === 'deferred') && !charge?.reversal?.at

  return <>
    <PageHeader title="Transaction details" backTo={listPath} backLabel="Back to financial records"
      description={student && [student.fullName, student.studentId, student.email].filter(Boolean).join(' · ')} />
    {message && <Notice tone="success">{message}</Notice>}
    {detailsError ? <ErrorNotice title="Transaction could not be loaded" error={detailsError} onRetry={() => setRefresh(value => value + 1)} />
      : !details ? <Loading label="Loading transaction…" />
      : <div className="staff-review-grid financial-record-layout">
        <ReviewPanel title="Settlement details">
          <dl className="detail-grid settlement-fields">
            <div><dt>Amount</dt><dd>{amount(charge)}</dd></div>
            <div><dt>Payment status</dt><dd>{statusLabel(details.status)}</dd></div>
            <div><dt>Payment method</dt><dd>{optionLabel(details.settlementOption)}</dd></div>
            <div><dt>Transaction date</dt><dd>{formatDate(details.date)}</dd></div>
            <div><dt>Request ID</dt><dd>{charge.approval?.sourceRequest || 'No linked request'}</dd></div>
            <div><dt>{details.deferredCharge ? 'Deferred-charge reference' : 'Transaction reference'}</dt><dd>{details.reference || '—'}</dd></div>
            {details.deferredCharge && <div><dt>Installment</dt><dd>{details.deferredCharge.installment?.label}<small>Due {formatDate(details.deferredCharge.installment?.dueAt)} · {details.deferredCharge.status}</small></dd></div>}
            {charge.reversal?.at && <div><dt>Reversal</dt><dd>{charge.reversal.kind === 'refund' ? 'Refunded to wallet' : 'Deferred charge cancelled'}<small>{charge.reversal.reference} · {formatDate(charge.reversal.at)}</small></dd></div>}
          </dl>
        </ReviewPanel>
        <ReviewPanel title="Approved courses">
          <div className="approved-course-line">
            <span className="muted">{charge.approval?.hours ?? 0} extra hours</span>
            <ul>{charge.approval?.courses?.map(course => <li key={course._id}><strong>{course.courseCode}</strong> · {course.name}</li>)}</ul>
          </div>
        </ReviewPanel>
        {canReverse && !message && <section className="panel staff-wide staff-reversal">
          <header className="panel-header"><h2>{refundable ? 'Refund payment' : 'Cancel deferral'}</h2></header>
          <div className="panel-body stack">
            <p>{refundable ? 'The payment returns to the student wallet.' : 'The charge is removed from the next installment.'} This revokes the extra hours and registrations created by this request.</p>
            <label className="field">Cancellation reason<textarea rows={3} maxLength={500} disabled={reversing} value={reversalReason} onChange={event => setReversalReason(event.target.value)} /></label>
            {reversalError && <ErrorNotice title="Cancellation could not be completed" error={reversalError} />}
            <div><button type="button" className="btn btn-danger" disabled={reversing || reversalReason.trim().length < 3} onClick={reverseSelected}>{reversing ? 'Saving…' : refundable ? 'Refund and revoke extra hours' : 'Cancel deferral and revoke extra hours'}</button></div>
          </div>
        </section>}
      </div>}
  </>
}
