import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
export default function LegacyStudentRedirect({ page }) {
  const { user } = useAuth()
  const { search } = useLocation()
  const base = user.role === 'administrator' ? '/admin' : ''
  const id = new URLSearchParams(search).get('id')
  const target = page === 'details' && id ? base + '/students/' + encodeURIComponent(id) : page === 'search' ? base + '/student-search' + search : base + '/students' + search
  return <Navigate to={target} replace />
}
