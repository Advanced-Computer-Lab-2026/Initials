import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'

import ProtectedRoute from './components/ProtectedRoute'
import AppShell from './components/AppShell'
import RoleHomeRedirect from './components/RoleHomeRedirect'
import LegacyStudentRedirect from './components/LegacyStudentRedirect'
import { Loading } from './components/ui'
import NotFound from './pages/NotFound'

import { useAuth } from './context/AuthContext'
import { studentScheduleRoutes, coordinatorScheduleRoutes } from './features/schedule/routes.jsx'

import './styles/TermControls.css'
import { advisorGroupCRoutes, coordinatorGroupCRoutes, studentGroupCRoutes } from './features/group-c/routes.jsx'
import { evaluationRoutes } from './features/evaluations/routes.jsx'

const Login = lazy(() => import('./pages/Login'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Home = lazy(() => import('./pages/Home'))
const Profile = lazy(() => import('./pages/Profile'))
const Notifications = lazy(() => import('./pages/Notifications'))
const AdvisingStudents = lazy(() => import('./pages/AdvisingStudents'))
const StaffSlotChangeRequests = lazy(() => import('./pages/StaffSlotChangeRequests'))
const AdvisorsPage = lazy(() => import('./pages/AdvisorsPage'))
const MyCourses = lazy(() => import('./pages/MyCourses'))
const CourseProjects = lazy(() => import('./pages/CourseProjects'))
const JTARecruitment = lazy(() => import('./pages/JTARecruitment'))
const CareerPathPage = lazy(() => import('./pages/CareerPathPage'))
const Wallet = lazy(() => import('./pages/Wallet'))
const ExtraHoursPayments = lazy(() => import('./pages/ExtraHoursPayments'))
const ExtraHoursFinancialRecordsPage = lazy(() => import('./pages/ExtraHoursFinancialRecordsPage'))
const SchedulingPreferences = lazy(() => import('./pages/SchedulingPreferences'))
const ExtraHoursRequests = lazy(() => import('./pages/coordinator/ExtraHoursRequests'))
const MyExtraHours = lazy(() => import('./pages/student/MyExtraHours'))
const AdvisorExtraHours = lazy(() => import('./pages/advisor/AdvisorExtraHours'))
const ManageTermsPage = lazy(() => import('./pages/admin/ManageTermsPage'))
const ManageCatalogPage = lazy(() => import('./pages/admin/ManageCatalogPage'))
const ManageElectiveMappings = lazy(() => import('./pages/admin/ManageElectiveMappings'))
const ManageOfferingsPage = lazy(() => import('./pages/admin/ManageOfferingsPage'))
const ManageUsersPage = lazy(() => import('./pages/admin/ManageUsersPage'))
const StudentWorkflowList = lazy(() => import('./features/student-workflow/StudentWorkflowList'))
const PendingWorkDashboard = lazy(() => import('./features/student-workflow/PendingWorkDashboard'))
const ScheduleHistoryPage = lazy(() => import('./features/schedule-history/ScheduleHistoryPage'))
const StudentSearch = lazy(() => import('./features/student-search/StudentSearch'))
const StudentDetails = lazy(() => import('./features/student-details/StudentDetails'))
const AcademicRecordsHome = lazy(() => import('./features/academic/AcademicRecordsHome'))
const RoomAvailability = lazy(() => import('./pages/RoomAvailability'))

function AccountPage({ page }) {
  const { user } = useAuth()
  if (user.role === 'administrator') return <Navigate to={'/admin/' + page} replace />
  if (page === 'rooms') return <RoomAvailability />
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
    <Suspense fallback={<Loading label="Loading page…" />}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<HomePage />} />
          <Route path="/profile" element={<AccountPage page="profile" />} />
          <Route path="/notifications" element={<AccountPage page="notifications" />} />
          {/* Feature 02: every signed-in user (administrators use /admin/rooms). */}
          <Route path="/rooms" element={<AccountPage page="rooms" />} />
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
          <Route path="/teaching/jta" element={<JTARecruitment />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['dr']} />}>
        <Route element={<AppShell />}>
          <Route path="/teaching/projects" element={<Navigate to="/teaching" replace />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={['student', 'ta', 'dr']} />}>
        <Route element={<AppShell />}>
          {evaluationRoutes}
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
          <Route path="/student/projects" element={<CourseProjects />} />
          <Route path="/my-advisor" element={<Navigate to="/" replace />} />
          <Route path="/academic-records" element={<AcademicRecordsHome />} />
          <Route path="/course-progress" element={<Navigate to="/academic-records" replace />} />
          <Route path="/academic-history" element={<Navigate to="/academic-records" replace />} />
          <Route path="/transcript" element={<Navigate to="/academic-records?view=transcript" replace />} />
          <Route path="/wallet" element={<AdvisingStudentOnly><Wallet /></AdvisingStudentOnly>} />
          <Route path="/payments" element={<AdvisingStudentOnly><ExtraHoursPayments /></AdvisingStudentOnly>} />
          <Route path="/student/extra-hours" element={<AdvisingStudentOnly><MyExtraHours /></AdvisingStudentOnly>} />
          <Route path="/scheduling-preferences" element={<SchedulingPreferences />} />
          <Route path="/student/jta" element={<JTARecruitment />} />
          <Route path="/career-path" element={<CareerPathPage />} />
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
          <Route path="elective-mappings" element={<ManageElectiveMappings />} />
          <Route path="offerings" element={<ManageOfferingsPage />} />
          <Route path="users" element={<ManageUsersPage />} />
          <Route path="students" element={<StudentWorkflowList />} />
          <Route path="student-search" element={<StudentSearch />} />
          <Route path="students/:id/:section?" element={<StudentDetails />} />
          <Route path="extra-hours-financial-records" element={<ExtraHoursFinancialRecordsPage />} />
          <Route path="extra-hours-financial-records/:chargeId" element={<ExtraHoursFinancialRecordsPage />} />
          <Route path="schedule-history" element={<ScheduleHistoryPage />} />
          <Route path="rooms" element={<RoomAvailability />} />
          <Route path="profile" element={<Profile />} />
          <Route path="notifications" element={<Notifications />} />
        </Route>
      </Route>

      <Route path="/" element={<RoleHomeRedirect />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
    </Suspense>
  )
}

export default App
