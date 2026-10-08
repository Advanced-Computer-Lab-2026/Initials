import { Fragment, useEffect, useMemo, useState } from 'react'
import api from '../api/axios'
import AdvisorHistoryTable from './AdvisorHistoryTable'

export default function AdvisorManagement() {
  const [advisors, setAdvisors] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  // The advisor whose history is open, and that history once it has loaded.
  const [historyEmail, setHistoryEmail] = useState('')
  const [history, setHistory] = useState(null)
  const [studentId, setStudentId] = useState('')
  const [advisorEmail, setAdvisorEmail] = useState('')
  const [busy, setBusy] = useState(false)
  // Result of the last assign or reassign, shown inside the assign card.
  const [assignNotice, setAssignNotice] = useState(null)
  const [error, setError] = useState('')
  // Result of the last Add/Remove, shown under the advisor's own row.
  const [rowNotice, setRowNotice] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/advisors', { signal: controller.signal })
      .then(({ data }) => { setAdvisors(data.advisors || []); setLoadError('') })
      .catch((err) => { if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Could not load advisors.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return advisors.filter((advisor) => !term || [advisor.fullName, advisor.email].some((value) => value?.toLowerCase().includes(term)))
  }, [advisors, query])

  async function run(action) {
    setBusy(true); setError('')
    try { await action() } catch (err) { setError(err.response?.data?.message || 'Could not complete the request. Please try again.') }
    finally { setBusy(false) }
  }
  async function loadHistory(email) {
    const { data } = await api.get('/advisors/search', { params: { email } })
    setHistory(data.history || [])
  }
  function toggleHistory(advisor) {
    if (historyEmail === advisor.email) { setHistoryEmail(''); return }
    setHistoryEmail(advisor.email); setHistory(null)
    run(() => loadHistory(advisor.email))
  }
  async function membership(advisor) {
    setBusy(true); setError(''); setRowNotice(null)
    try {
      const { data } = advisor.inAdvisingSystem ? await api.patch('/advisors/remove', { email: advisor.email }) : await api.post('/advisors', { email: advisor.email })
      setAdvisors((previous) => previous.map((item) => item.email === data.advisor.email ? data.advisor : item))
      setRowNotice({ email: advisor.email, ok: true, text: data.message })
    } catch (err) {
      setRowNotice({ email: advisor.email, ok: false, text: err.response?.data?.message || 'Could not complete the request. Please try again.' })
    } finally { setBusy(false) }
  }
  async function assign(event) {
    event.preventDefault()
    setBusy(true); setError(''); setAssignNotice(null)
    try {
      const { data } = await api.post('/advisors/assign', { studentId: studentId.trim(), advisorEmail: advisorEmail.trim() })
      setAssignNotice({ ok: true, text: data.message })
      if (data.changed) setStudentId('')
      // The assignment may have added or closed a row in the history on screen.
      if (historyEmail) await loadHistory(historyEmail).catch(() => setHistory(null))
    } catch (err) {
      setAssignNotice({ ok: false, text: err.response?.data?.message || 'Could not assign the advisor. Please try again.' })
    } finally { setBusy(false) }
  }

  return <section className="portal-page advisor-management">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">COORDINATOR WORKSPACE</p><h1>Advisor management</h1><p>Add or remove advisors, review their advising history and assign students to them.</p></div></header>
    {error && <p className="portal-error" role="alert">{error}</p>}
    <section className="portal-card advisor-management-card"><h2>Advisors</h2><p>Add an advisor to the advising system or remove one from it. Removing never deletes the account or its history.</p>
      <label htmlFor="advisor-filter">Filter by name or GUC email<input id="advisor-filter" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="advisor@guc.edu.eg" /></label>
      {loading ? <div className="portal-state" role="status">Loading advisors…</div>
        : loadError ? <div className="portal-error advisor-history" role="alert">{loadError}<button className="portal-button secondary" onClick={() => { setLoading(true); setReload((value) => value + 1) }}>Retry</button></div>
        : <div className="users-table-wrap advisor-history">
          <table className="users-table"><thead><tr><th>Advisor</th><th>Advising system</th><th>Account status</th><th>Actions</th></tr></thead>
            <tbody>{visible.map((advisor) => <Fragment key={advisor.email}>
              <tr>
                <td><strong>{advisor.fullName || 'Unnamed advisor'}</strong><small>{advisor.email}</small></td>
                <td><span className="users-role">{advisor.inAdvisingSystem ? 'In advising system' : 'Not in advising system'}</span></td>
                <td><span className={'users-status ' + (advisor.isActive ? 'active' : 'inactive')}><i />{advisor.isActive ? 'Active' : 'Deactivated'}</span></td>
                <td><div className="advisor-actions">
                  <button className="portal-button secondary" aria-expanded={historyEmail === advisor.email} aria-label={(historyEmail === advisor.email ? 'Hide history of ' : 'Show history of ') + (advisor.fullName || advisor.email)} onClick={() => toggleHistory(advisor)} disabled={busy}>{historyEmail === advisor.email ? 'Hide history' : 'History'}</button>
                  <button className={'portal-button ' + (advisor.inAdvisingSystem ? 'users-deactivate' : '')} aria-label={(advisor.inAdvisingSystem ? 'Remove ' : 'Add ') + (advisor.fullName || advisor.email)} onClick={() => membership(advisor)} disabled={busy}>{advisor.inAdvisingSystem ? 'Remove advisor' : 'Add advisor'}</button>
                </div></td>
              </tr>
              {rowNotice?.email === advisor.email && <tr><td colSpan={4} className="advisor-history-cell"><p className={rowNotice.ok ? 'users-success' : 'portal-error'} role={rowNotice.ok ? 'status' : 'alert'}>{rowNotice.text}</p></td></tr>}
              {historyEmail === advisor.email && <tr><td colSpan={4} className="advisor-history-cell"><h3>Advising history of {advisor.fullName || advisor.email}</h3>
                {history ? <AdvisorHistoryTable history={history} emptyText="This advisor has not been assigned any students yet." /> : <div className="portal-state" role="status">{busy ? 'Loading history…' : 'History could not be loaded.'}</div>}
              </td></tr>}
            </Fragment>)}</tbody>
          </table>
          {visible.length === 0 && <div className="portal-state">{advisors.length === 0 ? 'There are no advisor accounts yet.' : 'No advisors match your filter.'}</div>}
        </div>}
      {!loading && !loadError && <p className="users-result-count">Showing {visible.length} of {advisors.length} advisors</p>}
    </section>
    <section className="portal-card advisor-management-card"><h2>Assign or reassign an advisor</h2><p>Existing schedules, requests, plans and advisor history are preserved.</p>
      <form onSubmit={assign}><div className="advisor-assignment-fields"><label htmlFor="assign-student">Student ID<input id="assign-student" required pattern="[0-9]{2}-[0-9]+" title="Student ID must look like 64-12345: two digits, a dash, then digits" value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="64-12345" disabled={busy} /></label><label htmlFor="assign-advisor">Advisor GUC email<input id="assign-advisor" type="email" required value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)} placeholder="advisor@guc.edu.eg" disabled={busy} /></label></div><button className="portal-button" disabled={busy}>{busy ? 'Please wait…' : 'Assign / Reassign advisor'}</button></form>
      {assignNotice && <p className={'advisor-assign-notice ' + (assignNotice.ok ? 'users-success' : 'portal-error')} role={assignNotice.ok ? 'status' : 'alert'}>{assignNotice.text}</p>}
    </section>
  </section>
}
