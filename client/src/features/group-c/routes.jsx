import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

const AdvisorRequestsPage = lazy(() => import('./AdvisorRequestsPage'))
const GraduationPlansPage = lazy(() => import('./GraduationPlansPage'))
const PlanEditorPage = lazy(() => import('./PlanEditorPage'))
const RemovalRequestsPage = lazy(() => import('./RemovalRequestsPage'))
const PlanReviewsPage = lazy(() => import('./PlanReviewsPage'))
const ExitExamReviewsPage = lazy(() => import('./ExitExamReviewsPage'))
const MyGraduationPage = lazy(() => import('./MyGraduationPage'))

function AdvisorOnly({ children }) {
  const { user } = useAuth()
  return user.inAdvisingSystem ? children : <Navigate to="/dashboard" replace />
}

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
