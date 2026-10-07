import { Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import AdvisingStudents from './pages/AdvisingStudents'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import RoleHomeRedirect from './components/RoleHomeRedirect'
import AdminLayout from './pages/admin/AdminLayout'
import AdminDashboard from './pages/admin/AdminDashboard'
import ManageTermsPage from './pages/admin/ManageTermsPage'
import ManageCatalogPage from './pages/admin/ManageCatalogPage'
import ManageOfferingsPage from './pages/admin/ManageOfferingsPage'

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
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={['advisor']} />}>
        <Route path="/advisor/students" element={<AdvisingStudents />} />
      </Route>
      <Route element={<ProtectedRoute roles={['administrator']} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="terms" element={<ManageTermsPage />} />
          <Route path="catalog" element={<ManageCatalogPage />} />
          <Route path="offerings" element={<ManageOfferingsPage />} />
          {/* <Route path="users" element={<ManageUsersPage />} /> */}
        </Route>
      </Route>
      <Route path="/" element={<RoleHomeRedirect />} />
    </Routes>
  )
}

export default App
