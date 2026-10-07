import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homePathForRole } from '../utils/roleHome'

// Sends "/" to the signed-in user's own dashboard, or to the login page.
export default function RoleHomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) {
    return <p style={{ padding: 16, color: 'var(--text-muted)' }}>Loading…</p>
  }

  return <Navigate to={user ? homePathForRole(user.role) : '/login'} replace />
}
