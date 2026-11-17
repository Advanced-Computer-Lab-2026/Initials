import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homePathForUser } from '../utils/roleHome'
import { Loading } from './ui'

export default function RoleHomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) return <Loading label="Checking your session…" />

  return <Navigate to={user ? homePathForUser(user) : '/login'} replace />
}
