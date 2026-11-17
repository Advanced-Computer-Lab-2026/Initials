import { Navigate, Route } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import AdvisorRequestsPage from './AdvisorRequestsPage'
import GraduationPlansPage from './GraduationPlansPage'
import PlanEditorPage from './PlanEditorPage'
import RemovalRequestsPage from './RemovalRequestsPage'
import PlanReviewsPage from './PlanReviewsPage'
import ExitExamReviewsPage from './ExitExamReviewsPage'
import MyGraduationPage from './MyGraduationPage'

// Group C routes: mandatory removals (64-69), graduation plans (103-107, 110-114), exit exams (108, 109, 115).
// App.jsx mounts each list inside the portal layout, behind the matching role check.

// Only teaching assistants who are currently advisors.
function AdvisorOnly({ children }) {
  const { user } = useAuth()
  return user.inAdvisingSystem ? children : <Navigate to="/dashboard" replace />
}

// Only advising students have a graduation plan.
function AdvisingStudentOnly({ children }) {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? children : <Navigate to="/dashboard" replace />
}

export const advisorGroupCRoutes = (
  <>
    <Route path="/advisor/requests" element={<AdvisorOnly><AdvisorRequestsPage /></AdvisorOnly>} />
    <Route path="/advisor/graduation-plans" element={<AdvisorOnly><GraduationPlansPage /></AdvisorOnly>} />
    <Route path="/advisor/graduation-plans/new" element={<AdvisorOnly><PlanEditorPage /></AdvisorOnly>} />
    <Route path="/advisor/graduation-plans/:planId" element={<AdvisorOnly><PlanEditorPage /></AdvisorOnly>} />
  </>
)

export const coordinatorGroupCRoutes = (
  <>
    <Route path="/coordinator/mandatory-removals" element={<RemovalRequestsPage />} />
    <Route path="/coordinator/graduation-plans" element={<PlanReviewsPage />} />
    <Route path="/coordinator/exit-exams" element={<ExitExamReviewsPage />} />
  </>
)

export const studentGroupCRoutes = (
  <Route path="/graduation-plan" element={<AdvisingStudentOnly><MyGraduationPage /></AdvisingStudentOnly>} />
)
