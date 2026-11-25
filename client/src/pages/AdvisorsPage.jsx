import { useEffect, useState } from 'react'
import api from '../api/axios'
import AdvisorHistoryTable from '../components/AdvisorHistoryTable'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import PaginatedList from '../components/PaginatedList'
import Icon from '../components/Icon'
import '../styles/AdvisingManagement.css'

export default function AdvisorsPage() {
  const [advisors, setAdvisors] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [historyEmail, setHistoryEmail] = useState('')
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState('')
  const [studentId, setStudentId] = useState('')
  const [advisorEmail, setAdvisorEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [assignNotice, setAssignNotice] = useState(null)
  const [memberEmail, setMemberEmail] = useState('')
  const [memberNotice, setMemberNotice] = useState(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.get('/advisors', { signal: controller.signal })
      .then(({ data }) => { setAdvisors(data.advisors || []); setLoadError('') })
      .catch((err) => { if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  const currentAdvisors = advisors.filter((advisor) => advisor.inAdvisingSystem && advisor.isActive)

  const typedEmail = memberEmail.trim().toLowerCase()
  const typedMatch = advisors.find((advisor) => advisor.email === typedEmail) || null
  const historyOpen = Boolean(typedMatch) && historyEmail === typedMatch.email

  async function loadHistory(email) {
    const { data } = await api.get('/advisors/search', { params: { email } })
    setHistory(data.history || [])
  }

  async function toggleHistory() {
    if (historyOpen) { setHistoryEmail(''); return }
    setHistoryEmail(typedMatch.email); setHistory(null); setHistoryError('')
    setBusy(true)
    try { await loadHistory(typedMatch.email) }
    catch (err) { setHistoryError(err.response?.data?.message || 'Check your connection and try again.') }
    finally { setBusy(false) }
  }

  async function changeMembership(add) {
    if (!typedEmail) { setMemberNotice({ ok: false, text: 'Enter the teaching assistant’s GUC email.' }); return }
    setBusy(true); setMemberNotice(null)
    try {
      const { data } = add
        ? await api.post('/advisors', { email: typedEmail }, { feedback: false })
        : await api.patch('/advisors/remove', { email: typedEmail }, { feedback: false })
      setAdvisors((previous) => previous.map((item) => item.email === data.advisor.email ? data.advisor : item))
      if (!data.advisor.inAdvisingSystem && advisorEmail === data.advisor.email) setAdvisorEmail('')
      setMemberNotice({ ok: true, text: data.message })
    } catch (err) {
      setMemberNotice({ ok: false, text: err.response?.data?.message || 'That change could not be saved. Try again.' })
    } finally { setBusy(false) }
  }

  async function assign(event) {
    event.preventDefault()
    setBusy(true); setAssignNotice(null)
    try {
      const { data } = await api.post('/advisors/assign', { studentId: studentId.trim(), advisorEmail: advisorEmail.trim() }, { feedback: false })
      setAssignNotice({ ok: true, text: data.message })
      if (data.changed) setStudentId('')
      if (historyEmail) await loadHistory(historyEmail).catch(() => setHistory(null))
    } catch (err) {
      setAssignNotice({ ok: false, text: err.response?.data?.message || 'The advisor could not be assigned. Try again.' })
    } finally { setBusy(false) }
  }

  if (loading) return <div className="page"><PageHeader title="Advisors" /><Loading label="Loading…" /></div>

  return (
    <div className="page advisor-management">
      <PageHeader title="Advisors" description="Manage advising access or assign a student." />
      <label className="search-field advisor-search"><Icon name="search" /><input type="search" aria-label="Search advisors" placeholder="Search advisors by name or email" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <PaginatedList defaultPageSize={5} showPageSize={false} className="advisor-directory" noun="advisors">
        {currentAdvisors.filter(advisor => `${advisor.fullName} ${advisor.email}`.toLowerCase().includes(search.toLowerCase())).map(advisor => <button key={advisor.email} type="button" className={`advisor-directory-row${memberEmail === advisor.email ? ' is-selected' : ''}`} onClick={() => { setMemberEmail(advisor.email); setMemberNotice(null); document.getElementById('member-heading')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }}><span className="advisor-avatar"><Icon name="advisor" /></span><span><strong>{advisor.fullName || advisor.email}</strong><small>{advisor.email}</small></span><span className="advisor-active">Active advisor</span><Icon name="chevron-right" /></button>)}
      </PaginatedList>
      {!currentAdvisors.some(advisor => `${advisor.fullName} ${advisor.email}`.toLowerCase().includes(search.toLowerCase())) && <EmptyState title={search ? 'No matching advisors' : 'No active advisors'}>{search ? 'Try another name or email.' : 'Add an advisor using their GUC email below.'}</EmptyState>}

      <div className="advisor-tasks">
        {loadError && <ErrorNotice error={loadError} title="Teaching assistants could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />}

        <section className="panel" aria-labelledby="member-heading">
          <div className="panel-header">
            <div><h2 id="member-heading">Add or remove an advisor</h2><p>Removing access keeps the teaching account and its history.</p></div>
          </div>
          <form className="panel-body" onSubmit={(event) => { event.preventDefault(); if (typedMatch && !typedMatch.inAdvisingSystem) changeMembership(true) }}>
            <div className="field" style={{ maxWidth: 460 }}>
              <label className="field-label" htmlFor="member-email">Teaching assistant’s GUC email</label>
              <input id="member-email" type="email" autoComplete="off" aria-describedby="member-email-hint" value={memberEmail} onChange={(event) => { setMemberEmail(event.target.value); setMemberNotice(null) }} placeholder="name@guc.edu.eg" disabled={busy} />
              <p className="field-hint" id="member-email-hint" role="status">
                {typedMatch
                  ? <><strong>{typedMatch.fullName || typedMatch.email}</strong> · {typedMatch.inAdvisingSystem ? 'currently an advisor' : 'not an advisor'}{!typedMatch.isActive && ' · account deactivated'}</>
                  : typedEmail ? 'No teaching assistant has this email. Check the spelling.' : ''}
              </p>
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" disabled={busy || !typedMatch || typedMatch.inAdvisingSystem} onClick={() => changeMembership(true)}>Add advisor</button>
              <button type="button" className="btn btn-danger" disabled={busy || !typedMatch || !typedMatch.inAdvisingSystem} onClick={() => changeMembership(false)}>Remove advisor</button>
              <button type="button" className="btn btn-ghost" disabled={busy || !typedMatch} aria-expanded={historyOpen} onClick={toggleHistory}>{historyOpen ? 'Hide advising history' : 'Show advising history'}</button>
            </div>
            {memberNotice && <div style={{ marginTop: 16 }}><Notice tone={memberNotice.ok ? 'success' : 'error'}>{memberNotice.text}</Notice></div>}
          </form>

          {historyOpen && (
            <div style={{ borderTop: '1px solid var(--border-subtle)' }}>
              {history ? <AdvisorHistoryTable history={history} emptyText="No students have been assigned to this teaching assistant." />
                : historyError ? <div className="panel-body"><ErrorNotice error={historyError} title="The history could not be loaded" /></div>
                : <Loading label="Loading history…" />}
            </div>
          )}
        </section>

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
                {currentAdvisors.length === 0 && <p className="field-hint">Add a teaching assistant as an advisor first.</p>}
              </div>
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Assign advisor'}</button></div>
            {assignNotice && <div style={{ marginTop: 16 }}><Notice tone={assignNotice.ok ? 'success' : 'error'}>{assignNotice.text}</Notice></div>}
          </form>
        </section>
      </div>
    </div>
  )
}
