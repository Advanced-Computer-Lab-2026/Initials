import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { PersonCell, PlanTerms, StatusBadge, errorText, formatDate } from './shared'

// Coordinator page for submitted graduation plans: list (Req 110), filter (111), search (112)
// and accept or reject one with a note (113). A rejected plan goes back to its advisor as a draft.

const STATUS_OPTIONS = ['Submitted', 'Accepted'].map((value) => ({ value, text: value }))
const emptyFilters = { status: '', advisor: '' }

function PlanView({ id, onBack, onReviewed }) {
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  useEffect(() => {
    api.get(`/graduation-plans/${id}`).then(({ data }) => setPlan(data.plan)).catch((loadError) => setError(errorText(loadError)))
  }, [id])

  async function review(status) {
    setBusy(true); setResult(null)
    try {
      const { data } = await api.patch(`/graduation-plans/${id}/review`, { status, responseNote: note.trim() }, { feedback: false })
      setPlan((current) => ({ ...current, status: data.plan.status, responseNote: data.plan.responseNote }))
      setResult({ ok: true, text: status === 'Accepted' ? 'Plan accepted. The student can now see it.' : 'Plan rejected. It went back to the advisor as a draft with your note.' })
      onReviewed()
    } catch (reviewError) {
      setResult({ ok: false, text: errorText(reviewError) })
    } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <button type="button" className="back-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={onBack}><Icon name="arrow-left" />Back to graduation plans</button>
      <PageHeader
        title={plan ? `Graduation plan: ${plan.student?.fullName}` : 'Graduation plan'}
        description={plan && `${plan.student?.studentId} · advisor ${plan.advisor?.fullName || '—'} · submitted ${formatDate(plan.submittedAt, true)}`}
        actions={plan && <StatusBadge status={plan.status} />}
      />
      {error ? <ErrorNotice error={error} title="This plan could not be loaded" />
        : !plan ? <Loading label="Loading plan…" />
        : (
          <div className="stack">
            <PlanTerms terms={plan.terms} />
            <section className="panel">
              <div className="panel-header"><h2>Review</h2></div>
              <div className="panel-body">
                {plan.status === 'Submitted' ? (
                  <>
                    <div className="field">
                      <label className="field-label" htmlFor="plan-note">Note to the advisor</label>
                      <textarea id="plan-note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} placeholder="Required when you reject, so the advisor knows what to fix" />
                    </div>
                    <div className="form-actions">
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => review('Accepted')}>Accept plan</button>
                      <button type="button" className="btn btn-danger" disabled={busy || !note.trim()} onClick={() => review('Rejected')}>Reject and return to advisor</button>
                    </div>
                  </>
                ) : plan.status === 'Draft' ? <p style={{ margin: 0 }}>This plan was returned to the advisor{plan.responseNote ? `: “${plan.responseNote}”` : '.'}</p>
                  : <dl className="detail-grid"><div><dt>Decision</dt><dd><StatusBadge status={plan.status} /></dd></div><div><dt>Note</dt><dd>{plan.responseNote || '—'}</dd></div></dl>}
                {result && <div style={{ marginTop: 16 }}><Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice></div>}
              </div>
            </section>
          </div>
        )}
    </div>
  )
}

export default function PlanReviewsPage() {
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [dates, setDates] = useState({ from: '', to: '' })
  const [advisors, setAdvisors] = useState(new Map())
  const [selectedId, setSelectedId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const params = {
      q: search.trim() || undefined,
      status: filters.status || undefined,
      advisor: filters.advisor || undefined,
      startDate: dates.from || undefined,
      // Include the whole last day.
      endDate: dates.to ? `${dates.to}T23:59:59.999` : undefined,
    }
    api.get('/graduation-plans/submitted', { params, signal: controller.signal })
      .then(({ data }) => {
        setPlans(data.plans || []); setError('')
        setAdvisors((current) => {
          const next = new Map(current)
          for (const plan of data.plans || []) if (plan.advisor?._id) next.set(plan.advisor._id, plan.advisor)
          return next
        })
      })
      .catch((loadError) => { if (!controller.signal.aborted) setError(errorText(loadError)) })
    return () => controller.abort()
  }, [search, filters, dates, reload])

  if (selectedId) return <PlanView id={selectedId} onBack={() => setSelectedId('')} onReviewed={() => setReload((value) => value + 1)} />

  const fields = [
    { key: 'status', label: 'Status', all: 'All statuses', options: STATUS_OPTIONS },
    { key: 'advisor', label: 'Advisor', all: 'All advisors', options: [...advisors.values()].map((advisor) => ({ value: advisor._id, text: advisor.fullName || advisor.email })) },
  ].map((field) => ({ ...field, value: filters[field.key] }))

  return (
    <div className="page">
      <PageHeader title="Graduation plans" description="Plans advisors have submitted. Open one to accept it or send it back with a note." />

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search by student ID, advisor name or email"
        fields={fields}
        onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))}
        onClear={() => { setSearch(''); setFilters(emptyFilters); setDates({ from: '', to: '' }) }}
      />
      <div className="toolbar">
        <label className="field" style={{ maxWidth: 200 }}><span className="field-label">Submitted from</span><input type="date" value={dates.from} onChange={(event) => setDates({ ...dates, from: event.target.value })} /></label>
        <label className="field" style={{ maxWidth: 200 }}><span className="field-label">Submitted to</span><input type="date" value={dates.to} onChange={(event) => setDates({ ...dates, to: event.target.value })} /></label>
      </div>

      {error ? <ErrorNotice error={error} title="Plans could not be loaded" onRetry={() => setReload((value) => value + 1)} />
        : !plans ? <Loading label="Loading plans…" />
        : plans.length === 0 ? <EmptyState title="No plans match">Try a different search, or remove a filter.</EmptyState>
        : (
          <DataTable>
            <thead><tr><th scope="col">Student</th><th scope="col">Advisor</th><th scope="col">Terms</th><th scope="col">Status</th><th scope="col">Submitted</th></tr></thead>
            <tbody>{plans.map((plan) => (
              <tr key={plan._id} className="is-clickable" tabIndex={0} aria-label={`Open the plan for ${plan.student?.studentId}`}
                onClick={() => setSelectedId(plan._id)}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(plan._id) } }}>
                <PersonCell person={plan.student} sub={plan.student?.studentId} />
                <PersonCell person={plan.advisor} />
                <td>{plan.terms?.length || 0}</td>
                <td><StatusBadge status={plan.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(plan.submittedAt, true)}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
      {plans && !error && <p className="count-note" role="status">{plans.length} {plans.length === 1 ? 'plan' : 'plans'}</p>}
    </div>
  )
}
