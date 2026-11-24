import AdvisingInfoCard from './AdvisingInfoCard'
import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { fetchStudentDetails } from '../student-workflow/studentWorkflowApi.js'
import { formatDate } from '../student-workflow/studentFormat.js'
import { useAuth } from '../../context/AuthContext'
import DataTable from '../../components/DataTable'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import StudentScheduleCard from './StudentScheduleCard.jsx'
import NormalBachelorSchedule from './NormalBachelorSchedule.jsx'
import AdvisingStudentRecords from './AdvisingStudentRecords.jsx'
import './AdvisingWorkspace.css'
import ScheduleHistoryTable from '../schedule-history/ScheduleHistoryTable.jsx'

function StudentDetails() {
  const { id: studentId } = useParams()
  const { user } = useAuth()
  const location = useLocation()
  const base = location.pathname.startsWith('/admin') ? '/admin' : ''
  const returnTo = location.state?.returnTo
  // Pages other than the student list that can open a student, and the label for going back to each.
  const OTHER_RETURN_LABELS = { '/pending-work': 'Back to pending work', [base + '/schedule-history']: 'Back to schedule history' }
  const returnLabel = OTHER_RETURN_LABELS[returnTo?.split('?')[0]]
  const cameFromList = returnTo && [base + '/students', base + '/student-search'].includes(returnTo.split('?')[0])
  const backUrl = cameFromList || returnLabel ? returnTo : base + '/students'
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function loadStudent() {
      await Promise.resolve()
      if (cancelled) return
      setStudent(null); setLoading(true); setError('')
      try {
        const data = await fetchStudentDetails(studentId)
        if (!cancelled) { setStudent(data); document.title = data.fullName + ' · GUC Portal' }
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadStudent()
    return () => { cancelled = true }
  }, [studentId, reload])

  const fields = student && [
    ['GUC email', student.gucEmail],
    ['Student ID', student.studentId],
    ['Student type', student.studentType],
    ['Major', student.major],
    ['Current semester', student.currentSemester],
    ['Academic standing', student.academicStanding ?? '—'],
    ['Account', student.accountStatus ?? '—'],
    ['Advisor', student.advisor ? <>{student.advisor.name}{student.advisor.email && <small>{student.advisor.email}</small>}</> : 'Not assigned'],
    ['Waiting on', student.blockingStep ?? 'Nothing'],
    ['Last updated', formatDate(student.lastUpdatedAt)],
  ]

  return (
    <div className="page">
      <PageHeader
        backTo={backUrl}
        backLabel={returnLabel ?? 'Back to students'}
        title={student ? student.fullName : 'Student'}
        description={student && `${student.studentId} · ${student.studentType} student`}
        actions={student && <Badge plain>{student.workflowStatus ?? 'No schedule yet'}</Badge>}
      />

      {loading && <Loading label="Loading student…" />}
      {error && <ErrorNotice error={error} title="This student could not be loaded" onRetry={() => setReload((value) => value + 1)} />}

      {student && (
        <div className="stack">
          <section className="panel student-profile-section">
            <div className="panel-header"><h2>Profile</h2></div>
            <div className="panel-body">
              <dl className="detail-grid">
                {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            </div>
          </section>

          {student.studentType === 'Advising' && <AdvisingInfoCard studentId={student.id} />}
          {student.studentType === 'Normal' && user.role === 'coordinator' && <NormalBachelorSchedule key={student.id} student={student} onSaved={() => setReload(value => value + 1)} />}
          <StudentScheduleCard studentId={student.id} />

          {user.role === 'coordinator' && student.studentType === 'Advising' && <AdvisingStudentRecords studentId={student.id} />}

          <section className="panel student-history-section">
            <div className="panel-header"><div><h2>Scheduling history</h2><p>Each completed step in this student’s scheduling, oldest first.</p></div></div>
            {student.history.length === 0 ? (
              <EmptyState boxed={false} title="Nothing recorded yet">Steps appear here as the student’s schedule moves forward.</EmptyState>
            ) : (
              <DataTable flush>
                <thead>
                  <tr>
                    <th scope="col">Step</th>
                    <th scope="col">Action</th>
                    <th scope="col">Status after</th>
                    <th scope="col">Done by</th>
                    <th scope="col">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {student.history.map((entry, index) => (
                    <tr key={entry.id}>
                      <td>{index + 1}</td>
                      <td>{entry.action}{entry.reason && <span className="cell-sub">{entry.reason}</span>}</td>
                      <td>{entry.status ?? '—'}</td>
                      <td>{entry.performedBy ? `${entry.performedBy.name}${entry.performedBy.role ? ` (${entry.performedBy.role})` : ''}` : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(entry.completedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </section>

          {student.studentType === 'Advising' && (
            <section className="panel">
              <div className="panel-header"><div><h2>Schedule history</h2><p>Each time this student’s schedule was processed or reopened, newest first.</p></div></div>
              {student.scheduleHistory.length === 0 ? (
                <EmptyState boxed={false} title="No history yet">Entries appear here when this schedule is processed or reopened.</EmptyState>
              ) : (
                <ScheduleHistoryTable entries={student.scheduleHistory} />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
}

export default StudentDetails
