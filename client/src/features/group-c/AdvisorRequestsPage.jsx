import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../../components/ui'
import { fetchAcademic } from '../academic/academicApi'
import { CourseCell, StatusBadge, errorText, formatDate } from './shared'

// Advisor page for Req 64 (ask the coordinator to remove a mandatory course)
// and Req 108 (ask for an exit exam for the student's one remaining failed course).

const CASE_TYPES = [
  { value: 'first-makeup', text: 'Failed the first makeup' },
  { value: 'second-makeup', text: 'Failed the second makeup' },
  { value: 'over-157-hours', text: 'Over 157 credit hours' },
  { value: 'restricted-pair', text: 'Restricted course pair' },
]

const emptyForm = { courseId: '', caseType: '', reason: '' }

export default function AdvisorRequestsPage() {
  const [tab, setTab] = useState('removal')
  const [students, setStudents] = useState([])
  const [studentsError, setStudentsError] = useState('')
  const [loadingStudents, setLoadingStudents] = useState(true)
  const [studentKey, setStudentKey] = useState('')
  const [candidates, setCandidates] = useState(null)
  const [candidatesError, setCandidatesError] = useState('')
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

  // The student's mandatory courses (failed or not attended) and their exit exam requests.
  useEffect(() => {
    if (!studentKey) return
    const controller = new AbortController()
    setCandidates(null); setCandidatesError(''); setExitRequests(null)
    fetchAcademic(`students/${encodeURIComponent(studentKey)}/mandatory-courses`, { signal: controller.signal })
      .then((data) => setCandidates(data.candidates || []))
      .catch((error) => { if (!controller.signal.aborted) setCandidatesError(error.message) })
    api.get(`/students/${studentKey}/exit-exam-requests`, { signal: controller.signal })
      .then(({ data }) => setExitRequests(data.requests || []))
      .catch(() => { if (!controller.signal.aborted) setExitRequests([]) })
    return () => controller.abort()
  }, [studentKey, reload])

  const switchTab = (next) => { setTab(next); setForm(emptyForm); setResult(null) }
  const chooseStudent = (id) => { setStudentKey(id); setForm(emptyForm); setResult(null) }

  // Only failed courses can get an exit exam.
  const courseOptions = (candidates || []).filter((course) => tab === 'removal' || course.reasons?.includes('failed'))

  async function submit(event) {
    event.preventDefault()
    setBusy(true); setResult(null)
    try {
      const { data } = tab === 'removal'
        ? await api.post('/mandatory-removals', { studentId: student.studentId, courseId: form.courseId, caseType: form.caseType, reason: form.reason.trim() }, { feedback: false })
        : await api.post(`/students/${student._id}/exit-exam-requests`, { courseId: form.courseId, reason: form.reason.trim() }, { feedback: false })
      setResult({ ok: true, text: `${data.message}. The coordinator will review it.` })
      setForm(emptyForm)
      setReload((value) => value + 1)
    } catch (error) {
      setResult({ ok: false, text: errorText(error) })
    } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <PageHeader title="Course requests" description="Ask the coordinator to remove a mandatory course, or to let a student take an exit exam instead of repeating a failed course." />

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
                    ? 'Choose the student and the mandatory course, the case it falls under, and why it should be removed.'
                    : 'Only allowed when the course is the student’s single remaining failed course and it is not offered in an upcoming term.'}</p>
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
                    <select id="req-course" required value={form.courseId} onChange={(event) => setForm({ ...form, courseId: event.target.value })} disabled={busy || !studentKey || !candidates}>
                      <option value="">{!studentKey ? 'Choose a student first' : !candidates ? 'Loading courses…' : courseOptions.length ? 'Choose a course' : 'No courses available'}</option>
                      {courseOptions.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.name}</option>)}
                    </select>
                    {candidatesError && <p className="field-error">{candidatesError}</p>}
                    {studentKey && candidates && courseOptions.length === 0 && (
                      <p className="field-hint">{tab === 'removal' ? 'This student has no failed or unattended mandatory courses.' : 'This student has no failed course that is still remaining.'}</p>
                    )}
                  </div>
                  {tab === 'removal' && (
                    <div className="field">
                      <label className="field-label" htmlFor="req-case">Case</label>
                      <select id="req-case" required value={form.caseType} onChange={(event) => setForm({ ...form, caseType: event.target.value })} disabled={busy}>
                        <option value="">Choose a case</option>
                        {CASE_TYPES.map((item) => <option key={item.value} value={item.value}>{item.text}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                <div className="field" style={{ marginTop: 16 }}>
                  <label className="field-label" htmlFor="req-reason">Reason</label>
                  <textarea id="req-reason" required rows={3} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} disabled={busy}
                    placeholder={tab === 'removal' ? 'Why this course should be removed from the student’s mandatory list' : 'Why the student cannot repeat this course'} />
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={busy || !form.courseId || !form.reason.trim()}>{busy ? 'Sending…' : 'Send to coordinator'}</button>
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
                    <DataTable flush>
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
