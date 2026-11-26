import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Home from './pages/Home'
import Profile from './pages/Profile'
import Notifications from './pages/Notifications'
import AdvisingStudents from './pages/AdvisingStudents'
import StaffSlotChangeRequests from './pages/StaffSlotChangeRequests'
import AdvisorsPage from './pages/AdvisorsPage'
import MyCourses from './pages/MyCourses'
import Wallet from './pages/Wallet'
import ExtraHoursPayments from './pages/ExtraHoursPayments'
import ExtraHoursFinancialRecordsPage from './pages/ExtraHoursFinancialRecordsPage'
import SchedulingPreferences from './pages/SchedulingPreferences'
import ExtraHoursRequests from './pages/coordinator/ExtraHoursRequests'
import MyExtraHours from './pages/student/MyExtraHours'
import AdvisorExtraHours from './pages/advisor/AdvisorExtraHours'
import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import RoleHomeRedirect from './components/RoleHomeRedirect'
import LegacyStudentRedirect from './components/LegacyStudentRedirect'
import ManageTermsPage from './pages/admin/ManageTermsPage'
import ManageCatalogPage from './pages/admin/ManageCatalogPage'
import ManageOfferingsPage from './pages/admin/ManageOfferingsPage'
import ManageUsersPage from './pages/admin/ManageUsersPage'
import StudentWorkflowList from './features/student-workflow/StudentWorkflowList'
import PendingWorkDashboard from './features/student-workflow/PendingWorkDashboard'
import ScheduleHistoryPage from './features/schedule-history/ScheduleHistoryPage'
import StudentSearch from './features/student-search/StudentSearch'
import StudentDetails from './features/student-details/StudentDetails'
import { useAuth } from './context/AuthContext'
import { studentScheduleRoutes, coordinatorScheduleRoutes } from './features/schedule/routes.jsx'
import AcademicRecordsHome from './features/academic/AcademicRecordsHome'
import './styles/TermControls.css'
import { advisorGroupCRoutes, coordinatorGroupCRoutes, studentGroupCRoutes } from './features/group-c/routes.jsx'

function AccountPage({ page }) {
  const { user } = useAuth()
  if (user.role === 'administrator') return <Navigate to={'/admin/' + page} replace />
  return page === 'profile' ? <Profile /> : <Notifications />
}
function HomePage() {
  const { user } = useAuth()
  return user.role === 'administrator' ? <Navigate to="/admin" replace /> : <Home />
}
function AdvisingStudentsPage() {
  const { user } = useAuth()
  return user.inAdvisingSystem ? <AdvisingStudents /> : <Navigate to="/dashboard" replace />
}
function AdvisorOnly({ children }) {
  const { user } = useAuth()
  return user.inAdvisingSystem ? children : <Navigate to="/dashboard" replace />
}
function AdvisingStudentOnly({ children }) {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? children : <Navigate to="/dashboard" replace />
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<HomePage />} />
          <Route path="/profile" element={<AccountPage page="profile" />} />
          <Route path="/notifications" element={<AccountPage page="notifications" />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['ta']} />}>
        <Route element={<AppShell />}>
          <Route path="/advisor/students" element={<AdvisingStudentsPage />} />
          <Route path="/advisor/students/:studentId" element={<AdvisingStudentsPage />} />
          <Route path="/advisor/students/:studentId/:section" element={<AdvisingStudentsPage />} />
          <Route path="/advisor/extra-hours" element={<AdvisorOnly><AdvisorExtraHours /></AdvisorOnly>} />
          {advisorGroupCRoutes}
          <Route path="/advisor/slot-change-requests" element={<AdvisorOnly><StaffSlotChangeRequests /></AdvisorOnly>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['ta', 'dr']} />}>
        <Route element={<AppShell />}>
          <Route path="/teaching" element={<MyCourses />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['coordinator']} />}>
        <Route element={<AppShell />}>
          <Route path="/advisors" element={<AdvisorsPage />} />
          <Route path="/coordinator/extra-hours" element={<ExtraHoursRequests />} />
          <Route path="/coordinator/slot-change-requests" element={<StaffSlotChangeRequests />} />
          <Route path="/pending-work" element={<PendingWorkDashboard />} />
          <Route path="/schedule-history" element={<ScheduleHistoryPage />} />
          {coordinatorScheduleRoutes}
          {coordinatorGroupCRoutes}
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['student']} />}>
        <Route element={<AppShell />}>
          <Route path="/my-advisor" element={<Navigate to="/" replace />} />
          <Route path="/academic-records" element={<AcademicRecordsHome />} />
          <Route path="/course-progress" element={<Navigate to="/academic-records" replace />} />
          <Route path="/academic-history" element={<Navigate to="/academic-records" replace />} />
          <Route path="/transcript" element={<Navigate to="/academic-records?view=transcript" replace />} />
          <Route path="/wallet" element={<AdvisingStudentOnly><Wallet /></AdvisingStudentOnly>} />
          <Route path="/payments" element={<AdvisingStudentOnly><ExtraHoursPayments /></AdvisingStudentOnly>} />
          <Route path="/student/extra-hours" element={<AdvisingStudentOnly><MyExtraHours /></AdvisingStudentOnly>} />
          <Route path="/scheduling-preferences" element={<SchedulingPreferences />} />
          {studentScheduleRoutes}
          {studentGroupCRoutes}
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['coordinator', 'administrator']} />}>
        <Route element={<AppShell />}>
          <Route path="/students" element={<StudentWorkflowList />} />
          <Route path="/student-search" element={<StudentSearch />} />
          <Route path="/students/:id/:section?" element={<StudentDetails />} />
          <Route path="/extra-hours-financial-records" element={<ExtraHoursFinancialRecordsPage />} />
          <Route path="/extra-hours-financial-records/:chargeId" element={<ExtraHoursFinancialRecordsPage />} />
        </Route>
        <Route path="/student-workflow.html" element={<LegacyStudentRedirect page="workflow" />} />
        <Route path="/student-search.html" element={<LegacyStudentRedirect page="search" />} />
        <Route path="/student-details.html" element={<LegacyStudentRedirect page="details" />} />
      </Route>

      <Route element={<ProtectedRoute roles={['administrator']} />}>
        <Route path="/admin" element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="terms" element={<ManageTermsPage />} />
          <Route path="catalog" element={<ManageCatalogPage />} />
          <Route path="offerings" element={<ManageOfferingsPage />} />
          <Route path="users" element={<ManageUsersPage />} />
          <Route path="students" element={<StudentWorkflowList />} />
          <Route path="student-search" element={<StudentSearch />} />
          <Route path="students/:id/:section?" element={<StudentDetails />} />
          <Route path="extra-hours-financial-records" element={<ExtraHoursFinancialRecordsPage />} />
          <Route path="extra-hours-financial-records/:chargeId" element={<ExtraHoursFinancialRecordsPage />} />
          <Route path="schedule-history" element={<ScheduleHistoryPage />} />
          <Route path="profile" element={<Profile />} />
          <Route path="notifications" element={<Notifications />} />
        </Route>
      </Route>

      <Route path="/" element={<RoleHomeRedirect />} />
      <Route path="*" element={<RoleHomeRedirect />} />
    </Routes>
  )
}

export default App
