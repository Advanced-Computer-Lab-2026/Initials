import { lazy } from 'react'
import { Navigate, Route, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

const EvaluationsPage = lazy(() => import('./EvaluationsPage'))
const CreateEvaluationPage = lazy(() => import('./CreateEvaluationPage'))
const StaffEvaluationDashboard = lazy(() => import('./StaffEvaluationDashboard'))
const StudentEvaluationPage = lazy(() => import('./StudentEvaluationPage'))
const ProjectEvaluationPage = lazy(() => import('./ProjectEvaluationPage'))

function LegacyCreation({ children }) {
  const { user } = useAuth()
  if (user.role === 'dr') return <Navigate to="/teaching" replace />
  return user.role === 'ta' ? children : <Navigate to="/evaluations" replace />
}

// One address per evaluation, so the links in student notifications (/evaluations/:id) work.
// Legacy links still open the existing dashboard for TAs and students.
function EvaluationPage() {
  const { user } = useAuth()
  const { id } = useParams()
  if (user.role === 'dr') return <Navigate to="/evaluations" replace />
  return user.role === 'ta' ? <StaffEvaluationDashboard key={id} id={id} /> : <StudentEvaluationPage key={id} id={id} />
}

function EvaluationIndex() {
  const { user } = useAuth()
  return user.role === 'student'
    ? <Navigate to="/student/projects?view=evaluation" replace />
    : <EvaluationsPage />
}

function ProjectEvaluationRoute() {
  const { user } = useAuth()
  const { projectId } = useParams()
  return user.role === 'student'
    ? <Navigate to={'/student/projects?' + new URLSearchParams({ project: projectId, view: 'evaluation' })} replace />
    : <ProjectEvaluationPage />
}

// Mount inside <ProtectedRoute roles={['student', 'ta', 'dr']}> and <AppShell>.
export const evaluationRoutes = (
  <>
    <Route path="/evaluations" element={<EvaluationIndex />} />
    <Route path="/evaluations/new" element={<LegacyCreation><CreateEvaluationPage /></LegacyCreation>} />
    <Route path="/evaluations/:id" element={<EvaluationPage />} />
    <Route path="/evaluations/project/:projectId" element={<ProjectEvaluationRoute />} />
  </>
)
