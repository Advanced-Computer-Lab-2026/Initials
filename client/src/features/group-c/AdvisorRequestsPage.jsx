import '../../styles/AdvisorPortal.css'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { fetchAcademic } from '../academic/academicApi'
import { CourseCell, StatusBadge, errorText, formatDate } from './shared'


const emptyForm = { courseId: '', caseType: '', reason: '' }

export default function AdvisorRequestsPage() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(params.get('type') === 'exit' ? 'exit' : 'removal')
  const [students, setStudents] = useState([])
  const [studentsError, setStudentsError] = useState('')
  const [loadingStudents, setLoadingStudents] = useState(true)
  const [studentKey, setStudentKey] = useState(params.get('student') || '')
  const [exitEligibility, setExitEligibility] = useState(null)
  const [candidates, setCandidates] = useState(null)
  const [candidatesError, setCandidatesError] = useState('')
  const [removalEligibility, setRemovalEligibility] = useState(null)
  const [eligibilityError, setEligibilityError] = useState('')
  const [exitRequests, setExitRequests] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [reload, setReload] = useState(0)

  const student = students.find((item) => item._id === studentKey) || null

  useEffect(() => {
    api.get('/advisor/students')
      .then(({ data }) => setStudents(data.students || []))
      .catch((error) => setStudentsError(errorText(error)))
      .finally(() => setLoadingStudents(false))
  }, [])

  useEffect(() => {
    if (!studentKey) return
    const controller = new AbortController()
    setCandidates(null); setCandidatesError(''); setExitRequests(null)
    setExitEligibility(null)
    setRemovalEligibility(null); setEligibilityError('')
    if (tab === 'exit') {
      api.get(`/students/${studentKey}/exit-exam-eligibility`, { signal: controller.signal })
        .then(({ data }) => {
          if (controller.signal.aborted) return
          setExitEligibility(data)
          setCandidates(data.course ? [{ id: String(data.course.id), code: data.course.courseCode, name: data.course.name, reasons: ['failed'] }] : [])
        })
        .catch(error => { if (!controller.signal.aborted) setCandidatesError(errorText(error)) })
    } else {
    api.get(`/mandatory-removals/eligibility/${studentKey}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRemovalEligibility(data) })
      .catch((error) => { if (!controller.signal.aborted) setEligibilityError(errorText(error)) })
    fetchAcademic(`students/${encodeURIComponent(studentKey)}/mandatory-courses`, { signal: controller.signal })
      .then((data) => setCandidates(data.candidates || []))
      .catch((error) => { if (!controller.signal.aborted) setCandidatesError(error.message) })
    }
    api.get(`/students/${studentKey}/exit-exam-requests`, { signal: controller.signal })
      .then(({ data }) => setExitRequests(data.requests || []))
      .catch(() => { if (!controller.signal.aborted) setExitRequests([]) })
    return () => controller.abort()
  }, [studentKey, reload, tab])

  const switchTab = (next) => { setTab(next); setForm(emptyForm); setResult(null) }
  const chooseStudent = (id) => { setStudentKey(id); setForm(emptyForm); setResult(null) }

  const courseOptions = (candidates || []).filter((course) => tab === 'removal'
    ? removalEligibility?.courses.some(item => item.courseId === course.id && item.cases.length > 0)
    : course.reasons?.includes('failed'))
  const eligibleCases = removalEligibility?.courses.find(item => item.courseId === form.courseId)?.cases || []
  const selectedCase = eligibleCases.find(item => item.value === form.caseType) || eligibleCases[0]

  async function submit(event) {
    event.preventDefault()
    setBusy(true); setResult(null)
    try {
      const { data } = tab === 'removal'
        ? await api.post('/mandatory-removals', { studentId: student.studentId, courseId: form.courseId, caseType: selectedCase?.value, termId: removalEligibility?.termId, reason: form.reason.trim() }, { feedback: false })
        : await api.post(`/students/${student._id}/exit-exam-requests`, { courseId: form.courseId, reason: form.reason.trim() }, { feedback: false })
      setResult({ ok: true, text: `${data.message}. The coordinator will review it.` })
      setForm(emptyForm)
      setReload((value) => value + 1)
    } catch (error) {
      setResult({ ok: false, text: errorText(error) })
      if (tab === 'removal') setReload(value => value + 1)
    } finally { setBusy(false) }
  }

  return (
    <div className="page advisor-portal">
      <PageHeader title="Removals and exit exams" description="Request a mandatory course removal or an exit exam." />

      <div className="tabs" role="tablist" aria-label="Request type" style={{ marginBottom: 20 }}>
        <button type="button" role="tab" className="tab" aria-selected={tab === 'removal'} onClick={() => switchTab('removal')}>Mandatory course removal</button>
        <button type="button" role="tab" className="tab" aria-selected={tab === 'exit'} onClick={() => switchTab('exit')}>Exit exam</button>
      </div>

      {loadingStudents ? <Loading label="Loading advising students…" />
        : studentsError ? <ErrorNotice error={studentsError} title="Advising students could not be loaded" />
        : (
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>{tab === 'removal' ? 'New removal request' : 'New exit exam request'}</h2>
                  <p>{tab === 'removal'
                    ? 'Choose the student and an eligible mandatory course. Available removal cases are checked automatically.'
                    : 'Check the remaining failed course, explain why it cannot be repeated, then send it for review.'}</p>
                </div>
              </div>
              <form className="panel-body" onSubmit={submit}>
                <div className="form-grid">
                  <div className="field">
                    <label className="field-label" htmlFor="req-student">Student</label>
                    <select id="req-student" required value={studentKey} onChange={(event) => chooseStudent(event.target.value)} disabled={busy}>
                      <option value="">{students.length ? 'Choose a student' : 'No advising students'}</option>
                      {students.map((item) => <option key={item._id} value={item._id}>{item.studentId} · {item.fullName}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="req-course">Course</label>
                    <select id="req-course" required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value, caseType: '' })} disabled={busy || !studentKey || !candidates || (tab === 'removal' && !removalEligibility)}>
                      <option value="">{!studentKey ? 'Choose a student first' : !candidates || (tab === 'removal' && !removalEligibility && !eligibilityError) ? 'Checking eligible courses…' : courseOptions.length ? 'Choose a course' : 'No eligible courses'}</option>
                      {courseOptions.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}
                    </select>
                    {candidatesError && <p className="field-error">{candidatesError}</p>}
                    {tab === 'exit' && exitEligibility && <p className="field-hint" role="status">{exitEligibility.reason}</p>}
                    {tab === 'removal' && eligibilityError && <p className="field-error">{eligibilityError}</p>}
                    {studentKey && candidates && (tab !== 'removal' || removalEligibility) && courseOptions.length === 0 && (tab === 'removal' || !exitEligibility?.reason) && (
                      <p className="field-hint">{tab === 'removal' ? 'No mandatory course currently qualifies for removal under these rules.' : 'This student has no failed course that is still remaining.'}</p>
                    )}
                  </div>
                  {tab === 'removal' && (
                    <div className="field">
                      <label className="field-label" htmlFor="req-case">Case</label>
                      <select id="req-case" required value={selectedCase?.value || ''} onChange={(event) => setForm({ ...form, caseType: event.target.value })} disabled={busy || !eligibleCases.length}>
                        {!eligibleCases.length && <option value="">Choose an eligible course first</option>}
                        {eligibleCases.map((item) => <option key={item.value} value={item.value}>{item.text}</option>)}
                      </select>
                      {selectedCase && <p className="field-hint">Only eligible cases are shown. The first eligible case is selected automatically.</p>}
                    </div>
                  )}
                </div>
                <div className="field" style={{ marginTop: 16 }}>
                  <label className="field-label" htmlFor="req-reason">Reason</label>
                  <textarea id="req-reason" required rows={3} maxLength={1000} style={{ resize: 'none' }} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} disabled={busy}
                    placeholder={tab === 'removal' ? 'Why this course should be removed from the student’s mandatory list' : 'Why the student cannot repeat this course'} />
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={busy || !form.courseId || !form.reason.trim() || (tab === 'removal' ? !selectedCase : !exitEligibility?.eligible)}>{busy ? 'Sending…' : 'Send to coordinator'}</button>
                  {tab === 'exit' && params.get('plan') && <Link className="btn btn-secondary" to={`/advisor/graduation-plans/${params.get('plan')}`}>Back to graduation plan</Link>}
                </div>
                {result && <div style={{ marginTop: 16 }}><Notice tone={result.ok ? 'success' : 'error'}>{result.text}</Notice></div>}
              </form>
            </section>

            {tab === 'exit' && studentKey && (
              <section className="panel">
                <div className="panel-header"><h2>{student?.fullName}’s exit exam requests</h2></div>
                {!exitRequests ? <Loading label="Loading requests…" />
                  : exitRequests.length === 0 ? <EmptyState boxed={false} title="No exit exam requests yet" />
                  : (
                    <DataTable layout="list" flush defaultPageSize={5} pageSizes={[5, 10, 20]}>
                      <thead><tr><th scope="col">Course</th><th scope="col">Reason</th><th scope="col">Status</th><th scope="col">Coordinator response</th><th scope="col">Sent</th></tr></thead>
                      <tbody>{exitRequests.map((request) => (
                        <tr key={request._id}>
                          <CourseCell course={request.course} />
                          <td>{request.reason}</td>
                          <td><StatusBadge status={request.status} /></td>
                          <td>{request.coordinatorResponse || <span className="muted">—</span>}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDate(request.createdAt)}</td>
                        </tr>
                      ))}</tbody>
                    </DataTable>
                  )}
              </section>
            )}
          </div>
        )}
    </div>
  )
}
