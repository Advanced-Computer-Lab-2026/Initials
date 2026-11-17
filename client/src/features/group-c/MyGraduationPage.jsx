import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import { useAuth } from '../../context/AuthContext'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'
import { CourseCell, PlanTerms, StatusBadge, errorText, formatDate } from './shared'

// Advising student page: their accepted graduation plan (Req 114) and their exit exam requests (Req 115).
export default function MyGraduationPage() {
  const { user } = useAuth()
  const userId = user._id || user.id
  const [plan, setPlan] = useState(undefined) // undefined = loading, null = none yet
  const [planError, setPlanError] = useState('')
  const [requests, setRequests] = useState(null)
  const [requestsError, setRequestsError] = useState('')

  useEffect(() => {
    api.get(`/graduation-plans/students/${userId}/accepted`)
      .then(({ data }) => setPlan(data.plan))
      .catch((error) => { if (error.response?.status === 404) setPlan(null); else { setPlan(null); setPlanError(errorText(error)) } })
    api.get(`/students/${userId}/exit-exam-requests`)
      .then(({ data }) => setRequests(data.requests || []))
      .catch((error) => setRequestsError(errorText(error)))
  }, [userId])

  const totalHours = (plan?.terms || []).flatMap((entry) => entry.courses || []).reduce((sum, course) => sum + (course?.creditHours || 0), 0)

  return (
    <div className="page">
      <PageHeader title="Graduation plan" description="The plan your advisor made for your remaining courses, once the coordinator accepts it, and any exit exam requested for you." />

      <div className="stack">
        <section>
          <h2 className="section-title">Accepted plan</h2>
          {plan === undefined ? <Loading label="Loading your plan…" />
            : planError ? <ErrorNotice error={planError} title="Your plan could not be loaded" />
            : !plan ? <EmptyState title="No accepted plan yet">Your advisor’s plan appears here after the coordinator accepts it.</EmptyState>
            : (
              <div className="stack">
                <p className="muted" style={{ margin: 0 }}>
                  Planned by {plan.advisor?.fullName || 'your advisor'} · {totalHours} credit hours in {plan.terms.length} {plan.terms.length === 1 ? 'term' : 'terms'}
                  {plan.responseNote ? ` · Coordinator: “${plan.responseNote}”` : ''}
                </p>
                <PlanTerms terms={plan.terms} />
              </div>
            )}
        </section>

        <section>
          <h2 className="section-title">Exit exam requests</h2>
          {requestsError ? <ErrorNotice error={requestsError} title="Your exit exam requests could not be loaded" />
            : !requests ? <Loading label="Loading requests…" />
            : requests.length === 0 ? <EmptyState title="No exit exam requests">If your advisor requests an exit exam for you, its status appears here.</EmptyState>
            : (
              <DataTable>
                <thead><tr><th scope="col">Course</th><th scope="col">Requested by</th><th scope="col">Status</th><th scope="col">Coordinator response</th><th scope="col">Requested</th></tr></thead>
                <tbody>{requests.map((request) => (
                  <tr key={request._id}>
                    <CourseCell course={request.course} />
                    <td>{request.advisor?.fullName || '—'}</td>
                    <td><StatusBadge status={request.status} /></td>
                    <td>{request.coordinatorResponse || <span className="muted">{request.status === 'Pending' ? 'Waiting for the coordinator' : '—'}</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDate(request.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </DataTable>
            )}
        </section>
      </div>
    </div>
  )
}
