import { useEffect, useState } from 'react'
import { fetchStudentDetails } from '../student-workflow/studentWorkflowApi.js'
import { formatDate } from '../student-workflow/studentFormat.js'
import '../student-workflow/studentWorkflow.css'
import './studentDetails.css'

const studentId = new URLSearchParams(window.location.search).get('id')

// Goes back to the list or search results the student was opened from, keeping their filters.
function goBack() {
  if (document.referrer.startsWith(window.location.origin)) {
    window.history.back()
  } else {
    window.location.assign('/student-workflow.html')
  }
}

function StudentDetails() {
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(Boolean(studentId))
  const [error, setError] = useState(studentId ? '' : 'No student selected')

  useEffect(() => {
    if (!studentId) return
    fetchStudentDetails(studentId)
      .then((data) => {
        setStudent(data)
        document.title = `${data.fullName} · Student Details`
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const fields = student && [
    ['GUC email', student.gucEmail],
    ['Student ID', student.studentId],
    ['Student type', student.studentType],
    ['Major', student.major],
    ['Current semester', student.currentSemester],
    ['Academic standing', student.academicStanding ?? '—'],
    ['Account status', student.accountStatus ?? '—'],
    [
      'Assigned Advisor',
      student.advisor ? `${student.advisor.name}${student.advisor.email ? ` (${student.advisor.email})` : ''}` : '—',
    ],
    ['Blocking step', student.blockingStep ?? '—'],
    ['Last update', formatDate(student.lastUpdatedAt)],
  ]

  return (
    <main className="sw-page">
      <button type="button" className="sw-button-secondary sd-back" onClick={goBack}>
        ← Back to students
      </button>

      {loading && <p className="sw-message">Loading student…</p>}
      {error && <p className="sw-message sw-error">Could not load student: {error}</p>}

      {student && (
        <>
          <header className="sw-header sd-header">
            <div>
              <h1>{student.fullName}</h1>
              <p>{student.studentId} · {student.studentType} student</p>
            </div>
            <span className="sw-status sd-status">{student.workflowStatus ?? 'No schedule yet'}</span>
          </header>

          <section className="sd-card">
            <h2>Student details</h2>
            <dl className="sd-fields">
              {fields.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="sd-card">
            <h2>Completed workflow actions</h2>
            {student.history.length === 0 ? (
              <p className="sw-message">No workflow actions completed yet.</p>
            ) : (
              <div className="sw-table-wrap">
                <table className="sw-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Action</th>
                      <th>Resulting status</th>
                      <th>Performed by</th>
                      <th>Completed at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {student.history.map((h, i) => (
                      <tr key={h.id}>
                        <td>{i + 1}</td>
                        <td>{h.action}</td>
                        <td>{h.status ?? '—'}</td>
                        <td>{h.performedBy ? `${h.performedBy.name}${h.performedBy.role ? ` (${h.performedBy.role})` : ''}` : '—'}</td>
                        <td>{formatDate(h.completedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  )
}

export default StudentDetails
