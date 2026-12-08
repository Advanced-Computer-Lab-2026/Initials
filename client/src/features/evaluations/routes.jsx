import { lazy } from 'react'
import { Navigate, Route, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

const EvaluationsPage = lazy(() => import('./EvaluationsPage'))
const CreateEvaluationPage = lazy(() => import('./CreateEvaluationPage'))
const StaffEvaluationDashboard = lazy(() => import('./StaffEvaluationDashboard'))
const StudentEvaluationPage = lazy(() => import('./StudentEvaluationPage'))

const isStaff = (user) => user.role === 'ta' || user.role === 'dr'

function StaffOnly({ children }) {
  const { user } = useAuth()
  return isStaff(user) ? children : <Navigate to="/evaluations" replace />
}

// One address per evaluation, so the links in student notifications (/evaluations/:id) work.
// Staff see the dashboard there; students see their team and the slots.
function EvaluationPage() {
  const { user } = useAuth()
  const { id } = useParams()
  return isStaff(user) ? <StaffEvaluationDashboard key={id} id={id} /> : <StudentEvaluationPage key={id} id={id} />
}

// Mount inside <ProtectedRoute roles={['student', 'ta', 'dr']}> and <AppShell>.
export const evaluationRoutes = (
  <>
    <Route path="/evaluations" element={<EvaluationsPage />} />
    <Route path="/evaluations/new" element={<StaffOnly><CreateEvaluationPage /></StaffOnly>} />
    <Route path="/evaluations/:id" element={<EvaluationPage />} />
  </>
)
