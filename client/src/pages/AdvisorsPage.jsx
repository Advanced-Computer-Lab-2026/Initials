import { Fragment, useEffect, useMemo, useState } from 'react'
import api from '../api/axios'
import AdvisorHistoryTable from '../components/AdvisorHistoryTable'
import DataTable from '../components/DataTable'
import Icon from '../components/Icon'
import { AccountStatus, Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'

// Coordinator page. Advisors are chosen from the teaching assistants: adding one switches their
// "Advisor" flag to yes, removing switches it back to no and keeps their account and history.
export default function AdvisorsPage() {
  const [advisors, setAdvisors] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  // The advisor whose history is open, and that history once it has loaded.
  const [historyEmail, setHistoryEmail] = useState('')
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const [studentId, setStudentId] = useState('')
  const [advisorEmail, setAdvisorEmail] = useState('')
  const [busy, setBusy] = useState(false)
  // Result of the last assignment, shown inside the assign form.
  const [assignNotice, setAssignNotice] = useState(null)
  // Result of the last add or remove, shown under that teaching assistant's own row.
  const [rowNotice, setRowNotice] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/advisors', { signal: controller.signal })
      .then(({ data }) => { setAdvisors(data.advisors || []); setLoadError('') })
      .catch((err) => { if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return advisors.filter((advisor) => !term || [advisor.fullName, advisor.email].some((value) => value?.toLowerCase().includes(term)))
  }, [advisors, query])

  // Only active teaching assistants who are advisors right now can be given students.
  const currentAdvisors = advisors.filter((advisor) => advisor.inAdvisingSystem && advisor.isActive)

  async function loadHistory(email) {
    const { data } = await api.get('/advisors/search', { params: { email } })
    setHistory(data.history || [])
  }

  async function toggleHistory(advisor) {
    if (historyEmail === advisor.email) { setHistoryEmail(''); return }
    setHistoryEmail(advisor.email); setHistory(null); setHistoryError('')
    setBusy(true)
    try { await loadHistory(advisor.email) }
    catch (err) { setHistoryError(err.response?.data?.message || 'Check your connection and try again.') }
    finally { setBusy(false) }
  }

  async function changeMembership(advisor) {
    setBusy(true); setRowNotice(null)
    try {
      const { data } = advisor.inAdvisingSystem
        ? await api.patch('/advisors/remove', { email: advisor.email }, { feedback: false })
        : await api.post('/advisors', { email: advisor.email }, { feedback: false })
      setAdvisors((previous) => previous.map((item) => item.email === data.advisor.email ? data.advisor : item))
      if (!data.advisor.inAdvisingSystem && advisorEmail === data.advisor.email) setAdvisorEmail('')
      setRowNotice({ email: advisor.email, ok: true, text: data.message })
    } catch (err) {
      setRowNotice({ email: advisor.email, ok: false, text: err.response?.data?.message || 'That change could not be saved. Try again.' })
    } finally { setBusy(false) }
  }

  async function assign(event) {
    event.preventDefault()
    setBusy(true); setAssignNotice(null)
    try {
      const { data } = await api.post('/advisors/assign', { studentId: studentId.trim(), advisorEmail: advisorEmail.trim() }, { feedback: false })
      setAssignNotice({ ok: true, text: data.message })
      if (data.changed) setStudentId('')
      // The assignment may have added or closed a row in the history on screen.
      if (historyEmail) await loadHistory(historyEmail).catch(() => setHistory(null))
    } catch (err) {
      setAssignNotice({ ok: false, text: err.response?.data?.message || 'The advisor could not be assigned. Try again.' })
    } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <PageHeader title="Advisors" description="Advisors are teaching assistants you add here. Removing one only stops them advising: they stay a teaching assistant, keep their account and keep their advising history." />

      <div className="stack">
        <section className="panel" aria-labelledby="assign-heading">
          <div className="panel-header">
            <div><h2 id="assign-heading">Assign a student to an advisor</h2><p>Reassigning keeps the student’s schedules, requests and advisor history.</p></div>
          </div>
          <form className="panel-body" onSubmit={assign}>
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="assign-student">Student ID</label>
                <input id="assign-student" required pattern="[0-9]{2}-[0-9]+" title="Two digits, a dash, then digits, for example 64-12345" value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="64-12345" disabled={busy} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="assign-advisor">Advisor</label>
                <select id="assign-advisor" required value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)} disabled={busy || currentAdvisors.length === 0}>
                  <option value="">{currentAdvisors.length === 0 ? 'No advisors yet' : 'Choose an advisor'}</option>
                  {currentAdvisors.map((advisor) => <option key={advisor.email} value={advisor.email}>{advisor.fullName || advisor.email}</option>)}
                </select>
                {!loading && currentAdvisors.length === 0 && <p className="field-hint">Add a teaching assistant as an advisor below first.</p>}
              </div>
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Assign advisor'}</button></div>
            {assignNotice && <div style={{ marginTop: 16 }}><Notice tone={assignNotice.ok ? 'success' : 'error'}>{assignNotice.text}</Notice></div>}
          </form>
        </section>

        <section aria-labelledby="advisors-heading">
          <h2 className="section-title" id="advisors-heading" style={{ marginBottom: 12 }}>Teaching assistants</h2>
          <div className="toolbar">
            <label className="search-field">
              <Icon name="search" />
              <input type="search" aria-label="Search teaching assistants" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or email" />
            </label>
          </div>

          {loading ? <Loading label="Loading teaching assistants…" />
            : loadError ? <ErrorNotice error={loadError} title="Teaching assistants could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
            : visible.length === 0 ? (
              <EmptyState title={advisors.length === 0 ? 'No teaching assistants yet' : 'No teaching assistants match your search'}>
                {advisors.length === 0 ? 'Teaching assistant accounts are created by an administrator. Once they exist, you can add them as advisors here.' : 'Try a different name or email.'}
              </EmptyState>
            ) : (
              <DataTable>
                <thead><tr><th scope="col">Teaching assistant</th><th scope="col">Advisor</th><th scope="col">Account</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{visible.map((advisor) => {
                  const name = advisor.fullName || advisor.email
                  const historyOpen = historyEmail === advisor.email
                  return (
                    <Fragment key={advisor.email}>
                      <tr>
                        <td><span className="cell-title">{advisor.fullName || 'Unnamed teaching assistant'}</span><span className="cell-sub">{advisor.email}</span></td>
                        <td><Badge tone={advisor.inAdvisingSystem ? 'success' : 'neutral'}>{advisor.inAdvisingSystem ? 'Yes' : 'No'}</Badge></td>
                        <td><AccountStatus active={advisor.isActive} /></td>
                        <td>
                          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={historyOpen} aria-label={(historyOpen ? 'Hide history of ' : 'Show history of ') + name} onClick={() => toggleHistory(advisor)} disabled={busy}>{historyOpen ? 'Hide history' : 'History'}</button>
                            <button type="button" className={'btn btn-sm ' + (advisor.inAdvisingSystem ? 'btn-danger' : 'btn-secondary')} aria-label={advisor.inAdvisingSystem ? 'Remove ' + name + ' as an advisor' : 'Add ' + name + ' as an advisor'} onClick={() => changeMembership(advisor)} disabled={busy}>{advisor.inAdvisingSystem ? 'Remove advisor' : 'Add as advisor'}</button>
                          </div>
                        </td>
                      </tr>
                      {rowNotice?.email === advisor.email && <tr><td colSpan={4} className="is-nested"><Notice tone={rowNotice.ok ? 'success' : 'error'}>{rowNotice.text}</Notice></td></tr>}
                      {historyOpen && (
                        <tr><td colSpan={4} className="is-nested">
                          <h3 className="section-title" style={{ marginBottom: 12 }}>Students advised by {name}</h3>
                          {history ? <div className="panel"><AdvisorHistoryTable history={history} emptyText="No students have been assigned to this teaching assistant." /></div>
                            : historyError ? <ErrorNotice error={historyError} title="The history could not be loaded" />
                            : <Loading label="Loading history…" />}
                        </td></tr>
                      )}
                    </Fragment>
                  )
                })}</tbody>
              </DataTable>
            )}
          {!loading && !loadError && <p className="count-note">Showing {visible.length} of {advisors.length} teaching assistants, {currentAdvisors.length} of them advisors</p>}
        </section>
      </div>
    </div>
  )
}
