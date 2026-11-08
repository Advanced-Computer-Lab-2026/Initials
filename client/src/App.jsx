import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import AdvisingStudents from './pages/AdvisingStudents'
import ExtraHoursRequests from './pages/coordinator/ExtraHoursRequests'
import MyExtraHours from './pages/student/MyExtraHours'
import AdvisorExtraHours from './pages/advisor/AdvisorExtraHours'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/coordinator/extra-hours" element={<ExtraHoursRequests />} />
          <Route path="/student/extra-hours" element={<MyExtraHours />} />
          <Route path="/advisor/extra-hours" element={<AdvisorExtraHours />} />
        </Route>
        <Route path="/advisor/students" element={<AdvisingStudents />} />
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}

export default App
