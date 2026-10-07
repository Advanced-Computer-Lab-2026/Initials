import { Link, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import NotificationBell from './NotificationBell'

const barStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '12px 16px',
  backgroundColor: 'var(--bg-surface)',
  borderBottom: '1px solid var(--border)',
  color: 'var(--text)',
}

const buttonStyle = {
  padding: '8px 14px',
  fontWeight: 600,
  color: 'var(--accent-text)',
  backgroundColor: 'var(--accent)',
  border: 'none',
  borderRadius: 8,
  cursor: 'pointer',
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <header style={barStyle}>
        <span>
          {user.fullName}{' '}
          <span style={{ color: 'var(--text-muted)' }}>({user.role})</span>
        </span>
        <Link to="/profile" style={{ color: 'var(--accent)' }}>
          Profile
        </Link>
        {user.role === 'administrator' && (
          <Link to="/admin" style={{ color: 'var(--accent)' }}>
            Admin portal
          </Link>
        )}
        {user.role === 'advisor' && (
          <Link to="/advisor/students" style={{ color: 'var(--accent)' }}>
            Advising students
          </Link>
        )}
        {/* Separate Vite entry points, so plain links instead of router links. */}
        {(user.role === 'coordinator' || user.role === 'administrator') && (
          <>
            <a href="/student-workflow.html" style={{ color: 'var(--accent)' }}>
              Student workflow
            </a>
            <a href="/student-search.html" style={{ color: 'var(--accent)' }}>
              Student search
            </a>
          </>
        )}
        <NotificationBell />
        <button type="button" style={buttonStyle} onClick={handleLogout}>
          Logout
        </button>
      </header>
      <main style={{ padding: 16 }}>
        <Outlet />
      </main>
    </>
  )
}
