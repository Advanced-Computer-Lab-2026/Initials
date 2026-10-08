import { useState } from 'react'
import api from '../api/axios'
import AdvisorHistoryTable from './AdvisorHistoryTable'

export default function AdvisorManagement() {
  const [email, setEmail] = useState('')
  const [advisor, setAdvisor] = useState(null)
  const [history, setHistory] = useState([])
  const [studentId, setStudentId] = useState('')
  const [advisorEmail, setAdvisorEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function run(action) {
    setBusy(true); setMessage(''); setError('')
    try { await action() } catch (err) { setError(err.response?.data?.message || 'Could not complete the request. Please try again.') }
    finally { setBusy(false) }
  }
  async function loadAdvisor(value) {
    const { data } = await api.get('/advisors/search', { params: { email: value } })
    setAdvisor(data.advisor); setHistory(data.history || [])
    return data.advisor
  }
  function search(event) {
    event.preventDefault(); setAdvisor(null)
    run(async () => { const found = await loadAdvisor(email.trim()); setAdvisorEmail(found.email) })
  }
  function assign(event) {
    event.preventDefault()
    run(async () => {
      const { data } = await api.post('/advisors/assign', { studentId: studentId.trim(), advisorEmail: advisorEmail.trim() })
      setMessage(data.message)
      // The assignment may have added or closed a row in the history on screen.
      if (advisor) await loadAdvisor(advisor.email)
    })
  }
  return <section className="portal-page advisor-management">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">COORDINATOR WORKSPACE</p><h1>Advisor management</h1><p>Look up advisors, review their advising history and assign students to them.</p></div></header>
    {error && <p className="portal-error" role="alert">{error}</p>}
    {message && <p className="users-success" role="status">{message}</p>}
    <section className="portal-card advisor-management-card"><h2>Find an advisor</h2><p>Search by GUC email to see an advisor and the students they have advised.</p>
      <form onSubmit={search} className="advisor-management-form"><label htmlFor="advisor-email">Advisor GUC email<input id="advisor-email" type="email" required value={email} onChange={(event) => { setEmail(event.target.value); setAdvisor(null) }} placeholder="advisor@guc.edu.eg" disabled={busy} /></label><button className="portal-button" disabled={busy}>Search</button></form>
      {advisor && <div className="advisor-management-result"><span className="portal-avatar">{advisor.fullName?.[0]}</span><div><strong>{advisor.fullName}</strong><p>{advisor.email}</p><span className={'users-status ' + (advisor.isActive ? 'active' : 'inactive')}><i />{advisor.isActive ? 'Active account' : 'Deactivated account'}</span></div></div>}
      {advisor && <div className="advisor-history"><h3>Advising history</h3><AdvisorHistoryTable history={history} emptyText="This advisor has not been assigned any students yet." /></div>}
    </section>
    <section className="portal-card advisor-management-card"><h2>Assign or reassign an advisor</h2><p>Existing schedules, requests, plans and advisor history are preserved.</p>
      <form onSubmit={assign}><div className="advisor-assignment-fields"><label htmlFor="assign-student">Student ID<input id="assign-student" required value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="64-12345" disabled={busy} /></label><label htmlFor="assign-advisor">Advisor GUC email<input id="assign-advisor" type="email" required value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)} placeholder="advisor@guc.edu.eg" disabled={busy} /></label></div><button className="portal-button" disabled={busy}>{busy ? 'Please wait…' : 'Assign / Reassign advisor'}</button></form>
    </section>
  </section>
}
