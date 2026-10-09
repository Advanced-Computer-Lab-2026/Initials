import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import Notifications from './pages/Notifications'
import AdvisingStudents from './pages/AdvisingStudents'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import RoleHomeRedirect from './components/RoleHomeRedirect'
import LegacyStudentRedirect from './components/LegacyStudentRedirect'
import AdminLayout from './pages/admin/AdminLayout'
import AdminDashboard from './pages/admin/AdminDashboard'
import ManageTermsPage from './pages/admin/ManageTermsPage'
import ManageCatalogPage from './pages/admin/ManageCatalogPage'
import ManageOfferingsPage from './pages/admin/ManageOfferingsPage'
import ManageUsersPage from './pages/admin/ManageUsersPage'
import InstructorsPage from './pages/admin/InstructorsPage'
import StudentWorkflowList from './features/student-workflow/StudentWorkflowList'
import StudentSearch from './features/student-search/StudentSearch'
import StudentDetails from './features/student-details/StudentDetails'
import { useAuth } from './context/AuthContext'
import AdvisorManagement from './components/AdvisorManagement'
import AssignedAdvisor from './components/AssignedAdvisor'
import { studentScheduleRoutes, coordinatorScheduleRoutes } from './features/schedule/routes.jsx'
import AcademicRecordsHome from './features/academic/AcademicRecordsHome'
import CourseProgressPage from './features/academic/CourseProgressPage'
import YearlyTranscriptPage from './features/academic/YearlyTranscriptPage'
import Wallet from './pages/Wallet'
import SchedulingPreferences from './pages/SchedulingPreferences'

function AccountRedirect({ page }) {
  const { user } = useAuth()
  return user.role === 'administrator' ? <Navigate to={'/admin/' + page} replace /> : page === 'profile' ? <Profile /> : <Notifications />
}
function DashboardHome() {
  const { user } = useAuth()
  return user.role === 'administrator' ? <Navigate to="/admin" replace /> : <Dashboard />
}
// Advisors removed from the advising system keep their account but not the advisor pages.
function AdvisorStudentsHome() {
  const { user } = useAuth()
  return user.inAdvisingSystem ? <AdvisingStudents /> : <Navigate to="/dashboard" replace />
}
// Only advising students have an advisor; a normal student is sent back to the dashboard.
function MyAdvisorHome() {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? <AssignedAdvisor /> : <Navigate to="/dashboard" replace />
}
function App() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route element={<ProtectedRoute />}>
      <Route element={<Layout />}>
        <Route path="/dashboard" element={<DashboardHome />} />
        <Route path="/profile" element={<AccountRedirect page="profile" />} />
        <Route path="/notifications" element={<AccountRedirect page="notifications" />} />
      </Route>
    </Route>
    <Route element={<ProtectedRoute roles={['advisor']} />}>
      <Route element={<Layout />}><Route path="/advisor/students" element={<AdvisorStudentsHome />} /></Route>
    </Route>
    <Route element={<ProtectedRoute roles={['coordinator']} />}>
      <Route element={<Layout />}><Route path="/advisors" element={<AdvisorManagement />} />{coordinatorScheduleRoutes}</Route>
    </Route>
    <Route element={<ProtectedRoute roles={['student']} />}>
      <Route element={<Layout />}>
        <Route path="/my-advisor" element={<MyAdvisorHome />} />
        <Route path="/academic-records" element={<AcademicRecordsHome />} />
        <Route path="/course-progress" element={<CourseProgressPage backHref="/academic-records" />} />
        <Route path="/academic-history" element={<Navigate to="/course-progress" replace />} />
        <Route path="/transcript" element={<YearlyTranscriptPage backHref="/academic-records" />} />
        <Route path="/wallet" element={<Wallet />} />
        <Route path="/scheduling-preferences" element={<SchedulingPreferences />} />
        {studentScheduleRoutes}
      </Route>
    </Route>
    <Route element={<ProtectedRoute roles={['coordinator', 'administrator']} />}>
      <Route element={<Layout />}>
        <Route path="/students" element={<StudentWorkflowList />} />
        <Route path="/student-search" element={<StudentSearch />} />
        <Route path="/students/:id" element={<StudentDetails />} />
      </Route>
      <Route path="/student-workflow.html" element={<LegacyStudentRedirect page="workflow" />} />
      <Route path="/student-search.html" element={<LegacyStudentRedirect page="search" />} />
      <Route path="/student-details.html" element={<LegacyStudentRedirect page="details" />} />
    </Route>
    <Route element={<ProtectedRoute roles={['administrator']} />}>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="terms" element={<ManageTermsPage />} />
        <Route path="catalog" element={<ManageCatalogPage />} />
        <Route path="offerings" element={<ManageOfferingsPage />} />
        <Route path="users" element={<ManageUsersPage />} />
        <Route path="instructors" element={<InstructorsPage />} />
        <Route path="students" element={<StudentWorkflowList />} />
        <Route path="student-search" element={<StudentSearch />} />
        <Route path="students/:id" element={<StudentDetails />} />
        <Route path="profile" element={<Profile />} />
        <Route path="notifications" element={<Notifications />} />
      </Route>
    </Route>
    <Route path="/" element={<RoleHomeRedirect />} />
    <Route path="*" element={<RoleHomeRedirect />} />
  </Routes>
}
export default App
