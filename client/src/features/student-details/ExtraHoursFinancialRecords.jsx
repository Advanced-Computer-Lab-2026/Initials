import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import Pagination from '../../components/Pagination'
import { Badge, EmptyState, ErrorNotice, Loading } from '../../components/ui'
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
  const [details, setDetails] = useState(null)
  const [detailsError, setDetailsError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [reversalReason, setReversalReason] = useState('')
  const [reversalError, setReversalError] = useState('')
  const [reversing, setReversing] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    let active = true
    setRecords(null); setError('')
    const params = new URLSearchParams()
    if (search.trim()) params.set('q', search.trim())
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
    api.get(`/extra-hours/financial-records${params.size ? `?${params}` : ''}`, { feedback: false })
      .then(response => { if (active) setRecords(response.data) })
      .catch(err => { if (active) setError(err.response?.data?.message || err.message) })
    return () => { active = false }
  }, [search, filters, reload])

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
    return [record.charge.student?.studentId, record.charge._id, record.reference]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(query))
  })
  useEffect(() => { setPage(1) }, [search, filters])
  const pagedRecords = visibleRecords?.slice((page - 1) * pageSize, page * pageSize)
  const hasCriteria = Boolean(query || Object.values(filters).some(Boolean))
  async function openDetails(id) {
    setSelectedId(id); setDetails(null); setDetailsError(''); setReversalReason(''); setReversalError('')
    try { setDetails(await api.get(`/extra-hours/financial-records/charge/${id}`, { feedback: false }).then(response => response.data)) }
    catch (err) { setDetailsError(err.response?.data?.message || err.message) }
  }
  async function reverseSelected() {
    if (!details || reversing) return
    const reason = reversalReason.trim()
    if (reason.length < 3) return setReversalError('Enter a cancellation reason of at least 3 characters.')
    setReversalError(''); setReversing(true)
    try {
      await api.post(`/extra-hours/financial-records/charge/${details.charge._id}/reverse`, { reason })
      setSelectedId(null); setDetails(null); setReversalReason(''); setReload(value => value + 1)
    } catch (err) {
      setReversalError(err.response?.data?.message || 'The financial record could not be reversed. Please try again.')
    } finally { setReversing(false) }
  }
  function exportVisible() {
    const header = ['Student', 'Student ID', 'Student email', 'Request ID', 'Amount', 'Currency', 'Settlement option', 'Reference', 'Status', 'Date', 'Installment', 'Installment due date']
    const rows = visibleRecords.map(record => [
      record.charge.student?.fullName, record.charge.student?.studentId, record.charge.student?.email,
      record.charge._id, (record.charge.amountMinor / 100).toFixed(2), record.charge.currency,
      optionLabel(record.settlementOption), record.reference, statusLabel(record.status), new Date(record.date).toISOString(),
      record.deferredCharge?.installment?.label, record.deferredCharge?.installment?.dueAt ? new Date(record.deferredCharge.installment.dueAt).toISOString() : '',
    ])
    const csv = [header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'extra-hours-financial-records.csv'; link.click()
    URL.revokeObjectURL(url)
  }

  return <section className="panel">
    <div className="panel-header"><div><h2>Transactions{visibleRecords && <span className="muted"> ({visibleRecords.length})</span>}</h2></div><button type="button" className="btn btn-primary" disabled={!visibleRecords?.length} onClick={exportVisible}>Export filtered records</button></div>
    <div className="panel-body">
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search financial records" placeholder="Student ID, request ID, transaction or deferred-charge reference" fields={fields} onChange={(key, value) => setFilters(current => ({ ...current, [key]: value }))} onClear={() => { setSearch(''); setFilters(EMPTY_FILTERS) }} />
    </div>
    {records === null && !error && <Loading label="Loading financial records…" />}
    {error && <ErrorNotice title="Financial records could not be loaded" error={error} onRetry={() => setReload(value => value + 1)} />}
    {visibleRecords?.length === 0 && <EmptyState boxed={false} title={hasCriteria ? 'No matching financial records' : 'No extra-hours financial records'}>{hasCriteria ? 'Try a different search or remove a filter.' : 'Payment and deferred-charge records will appear here.'}</EmptyState>}
    {visibleRecords?.length > 0 && <DataTable layout="list" paginate={false} flush>
      <thead><tr><th>Student</th><th>Request</th><th>Amount</th><th>Settlement option</th><th>Reference</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>{pagedRecords.map(record => <tr key={record.charge._id} tabIndex="0" className="is-clickable" onClick={() => openDetails(record.charge._id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetails(record.charge._id) } }} aria-label={`Open financial record ${record.charge._id}`}>
        <td><span className="cell-title">{record.charge.student?.fullName}</span><span className="cell-sub">{record.charge.student?.studentId}</span></td>
        <td>{record.charge._id}</td>
        <td><strong>{amount(record.charge)}</strong></td>
        <td>{optionLabel(record.settlementOption)}</td>
        <td>{record.deferredCharge ? record.reference : record.reference || '—'}</td>
        <td><Badge tone={record.status === 'paid' ? 'success' : ['failed', 'cancelled'].includes(record.status) ? 'danger' : ['pending', 'unpaid'].includes(record.status) ? 'warning' : 'neutral'}>{statusLabel(record.status)}</Badge></td>
        <td>{formatDate(record.date)}</td>
      </tr>)}</tbody>
    </DataTable>}
    {visibleRecords?.length > 0 && <Pagination page={page} pageSize={pageSize} totalItems={visibleRecords.length} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1) }} noun="financial records" />}
    {selectedId && <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Financial record details">
      <button type="button" className="absolute inset-0 bg-overlay" aria-label="Close financial record details" onClick={() => { setSelectedId(null); setDetails(null); setDetailsError(''); setReversalError('') }} />
      <section className="panel relative z-10 w-full max-w-3xl max-h-[90vh] overflow-auto">
        <div className="panel-header"><div><h2>Financial record details</h2><p>Extra-hours payment or deferred-charge information.</p></div><button type="button" className="btn btn-secondary" onClick={() => { setSelectedId(null); setDetails(null); setDetailsError(''); setReversalError('') }}>Close</button></div>
        <div className="panel-body stack">
          {detailsError && <ErrorNotice title="Details could not be loaded" error={detailsError} />}
          {!details && !detailsError && <Loading label="Loading financial record…" />}
          {details && <>
            <dl className="detail-grid">
              <div><dt>Student</dt><dd>{details.charge.student?.fullName}<small>{details.charge.student?.studentId} · {details.charge.student?.email}</small></dd></div>
              <div><dt>Request ID</dt><dd>{details.charge._id}</dd></div>
              <div><dt>Amount</dt><dd>{amount(details.charge)}</dd></div>
              <div><dt>Settlement option</dt><dd>{optionLabel(details.settlementOption)}</dd></div>
              <div><dt>Status</dt><dd>{statusLabel(details.status)}</dd></div>
              <div><dt>{details.deferredCharge ? 'Deferred-charge reference' : 'Transaction reference'}</dt><dd>{details.reference || '—'}</dd></div>
              <div><dt>Relevant date</dt><dd>{formatDate(details.date)}</dd></div>
              {details.deferredCharge && <div><dt>Installment</dt><dd>{details.deferredCharge.installment?.label}<small>Due {formatDate(details.deferredCharge.installment?.dueAt)} · {details.deferredCharge.status}</small></dd></div>}
              {details.charge.reversal?.at && <div><dt>Reversal</dt><dd>{details.charge.reversal.kind === 'refund' ? 'Refunded to wallet' : 'Deferred charge cancelled'}<small>{details.charge.reversal.reference} · {formatDate(details.charge.reversal.at)}</small></dd></div>}
            </dl>
            <div><h3 className="section-title">Approved extra hours and courses</h3><p>{details.charge.approval?.hours || 0} extra hours</p><ul>{details.charge.approval?.courses?.map(course => <li key={course._id}>{course.courseCode} — {course.name}</li>)}</ul></div>
            {['paid', 'deferred'].includes(details.status) && !details.charge.reversal?.at && <div className="stack" style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
              <div><h3 className="section-title">Cancel settled request</h3><p className="field-hint">A paid charge is refunded to the student wallet. An unpaid deferred charge is removed from the next installment. The entitlement and registrations created by this request are revoked.</p></div>
              <label className="field"><span>Cancellation reason</span><textarea value={reversalReason} maxLength="500" rows="3" onChange={event => setReversalReason(event.target.value)} placeholder="Explain why this approved request is being cancelled." /></label>
              {reversalError && <ErrorNotice title="Cancellation could not be completed" error={reversalError} />}
              <div><button type="button" className="btn btn-danger" disabled={reversing || reversalReason.trim().length < 3} onClick={reverseSelected}>{reversing ? 'Cancelling…' : details.status === 'paid' ? 'Refund and revoke extra hours' : 'Cancel deferral and revoke extra hours'}</button></div>
            </div>}
          </>}
        </div>
      </section>
    </div>}
  </section>
}
