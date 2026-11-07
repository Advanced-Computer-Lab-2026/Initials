import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import { EmptyState, ErrorNotice, Loading } from '../../components/ui'
import { formatDate } from '../student-workflow/studentFormat'

const optionLabel = option => ({ wallet: 'Wallet', gateway: 'Sandbox gateway', installment: 'Next installment', 'not selected': 'Not selected' }[option] || option)
const statusLabel = status => ({ unpaid: 'Awaiting payment choice', pending: 'Gateway payment pending', paid: 'Paid', deferred: 'Deferred to next installment', failed: 'Gateway payment failed', cancelled: 'Gateway payment cancelled' }[status] || status)
const amount = charge => `${(charge.amountMinor / 100).toFixed(2)} ${charge.currency}`
const EMPTY_FILTERS = { date: '', option: '', status: '' }

export default function ExtraHoursFinancialRecords() {
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)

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
    { key: 'status', label: 'Status', all: 'All statuses', options: [{ value: 'unpaid', text: 'Awaiting payment choice' }, { value: 'pending', text: 'Gateway payment pending' }, { value: 'paid', text: 'Paid' }, { value: 'deferred', text: 'Deferred to next installment' }, { value: 'failed', text: 'Gateway payment failed' }, { value: 'cancelled', text: 'Gateway payment cancelled' }] },
  ].map(field => ({ ...field, value: filters[field.key] }))

  return <section className="panel">
    <div className="panel-header"><div><h2>Financial records</h2><p>Extra-hours payments and deferred charges for all students.</p></div></div>
    <div className="panel-body">
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search financial records" placeholder="Student ID, request ID, transaction or deferred-charge reference" fields={fields} onChange={(key, value) => setFilters(current => ({ ...current, [key]: value }))} onClear={() => { setSearch(''); setFilters(EMPTY_FILTERS) }} />
    </div>
    {records === null && !error && <Loading label="Loading financial records…" />}
    {error && <ErrorNotice title="Financial records could not be loaded" error={error} onRetry={() => setReload(value => value + 1)} />}
    {records?.length === 0 && <EmptyState boxed={false} title="No extra-hours financial records">Payment and deferred-charge records will appear here.</EmptyState>}
    {records?.length > 0 && <DataTable flush>
      <thead><tr><th>Student</th><th>Request</th><th>Amount</th><th>Settlement option</th><th>Reference</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>{records.map(record => <tr key={record.charge._id}>
        <td>{record.charge.student?.fullName}<small>{record.charge.student?.studentId}</small></td>
        <td>{record.charge._id}</td>
        <td>{amount(record.charge)}</td>
        <td>{optionLabel(record.settlementOption)}</td>
        <td>{record.deferredCharge ? record.reference : record.reference || '—'}</td>
        <td>{statusLabel(record.status)}</td>
        <td>{formatDate(record.date)}</td>
      </tr>)}</tbody>
    </DataTable>}
  </section>
}
