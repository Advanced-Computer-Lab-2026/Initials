import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import { PersonCell, StatusBadge, errorText, formatDate } from './shared'

// Advisor page: start a plan (Req 103), the advisor's private drafts (Req 106) with edit (104)
// and delete (105), and the plans already sent to the coordinator (Reqs 107, 110-112).

const courseCount = (plan) => (plan.terms || []).reduce((sum, entry) => sum + (entry.courses?.length || 0), 0)

export default function GraduationPlansPage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('drafts')
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [students, setStudents] = useState([])
  const [newStudent, setNewStudent] = useState('')
  const [confirmDelete, setConfirmDelete] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get('/advisor/students').then(({ data }) => setStudents(data.students || [])).catch(() => setStudents([]))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setPlans(null); setError('')
    api.get(tab === 'drafts' ? '/graduation-plans/drafts' : '/graduation-plans/submitted', { signal: controller.signal })
      .then(({ data }) => setPlans(data.plans || []))
      .catch((loadError) => { if (!controller.signal.aborted) setError(errorText(loadError)) })
    return () => controller.abort()
  }, [tab, reload])

  async function remove(planId) {
    setBusy(true)
    try {
      await api.delete(`/graduation-plans/${planId}`)
      setConfirmDelete('')
      setReload((value) => value + 1)
    } catch { /* the toast shows the reason */ } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <PageHeader title="Graduation plans" description="Plan every remaining course of an advising student into the next terms. A plan stays a private draft until you submit it to the coordinator." />

      <div className="stack">
        <section className="panel">
          <div className="panel-header"><div><h2>Start a new plan</h2><p>You can save an unfinished plan as a draft and come back to it.</p></div></div>
          <form className="panel-body" onSubmit={(event) => { event.preventDefault(); navigate(`/advisor/graduation-plans/new?student=${encodeURIComponent(newStudent)}`) }}>
            <div className="toolbar" style={{ margin: 0 }}>
              <select aria-label="Student" required value={newStudent} onChange={(event) => setNewStudent(event.target.value)} style={{ maxWidth: 420 }}>
                <option value="">{students.length ? 'Choose an advising student' : 'No advising students'}</option>
                {students.map((student) => <option key={student._id} value={student.studentId}>{student.studentId} · {student.fullName}</option>)}
              </select>
              <button type="submit" className="btn btn-primary" disabled={!newStudent}><Icon name="plus" />New plan</button>
            </div>
          </form>
        </section>

        <div className="tabs" role="tablist" aria-label="Plans">
          <button type="button" role="tab" className="tab" aria-selected={tab === 'drafts'} onClick={() => setTab('drafts')}>My drafts</button>
          <button type="button" role="tab" className="tab" aria-selected={tab === 'sent'} onClick={() => setTab('sent')}>Sent to coordinator</button>
        </div>

        {error ? <ErrorNotice error={error} title="Plans could not be loaded" onRetry={() => setReload((value) => value + 1)} />
          : !plans ? <Loading label="Loading plans…" />
          : plans.length === 0 ? (
            <EmptyState title={tab === 'drafts' ? 'No drafts' : 'Nothing sent yet'}>
              {tab === 'drafts' ? 'Start a plan above. Plans the coordinator rejects also come back here.' : 'Plans you submit appear here with the coordinator’s decision.'}
            </EmptyState>
          ) : (
            <DataTable>
              <thead><tr>
                <th scope="col">Student</th><th scope="col">Status</th><th scope="col">Courses</th>
                <th scope="col">Coordinator note</th><th scope="col">{tab === 'drafts' ? 'Last saved' : 'Submitted'}</th>
                {tab === 'drafts' && <th scope="col">Actions</th>}
              </tr></thead>
              <tbody>{plans.map((plan) => (
                <tr key={plan._id}>
                  <PersonCell person={plan.student} sub={plan.student?.studentId} />
                  <td><StatusBadge status={plan.status} /></td>
                  <td>{courseCount(plan)} in {plan.terms?.length || 0} {plan.terms?.length === 1 ? 'term' : 'terms'}</td>
                  <td>{plan.responseNote || <span className="muted">—</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDate(tab === 'drafts' ? plan.updatedAt : plan.submittedAt, true)}</td>
                  {tab === 'drafts' && (
                    <td>
                      <div className="row-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate(`/advisor/graduation-plans/${plan._id}`)}>Edit</button>
                        {confirmDelete === plan._id ? (
                          <>
                            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => remove(plan._id)}>Confirm delete</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete('')}>Cancel</button>
                          </>
                        ) : <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(plan._id)}>Delete</button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}</tbody>
            </DataTable>
          )}
      </div>
    </div>
  )
}
