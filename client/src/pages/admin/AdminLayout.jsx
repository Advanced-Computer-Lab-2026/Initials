import { useEffect, useState } from 'react'
import { Outlet, NavLink, Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { homePathForUser } from '../../utils/roleHome'
import PortalIcon from '../../components/PortalIcon'
import NotificationBell from '../../components/NotificationBell'
import './adminPortal.css'

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const admin = user.role === 'administrator'
  const base = admin ? '/admin' : ''
  const roleLabel = { administrator: 'Administrator', coordinator: 'Coordinator', advisor: 'Advisor', student: 'Student' }[user.role]
  const links = [
    { name: 'Dashboard', path: admin ? '/admin' : '/dashboard', icon: 'dashboard' },
    ...(admin ? [
      { name: 'All users', path: '/admin/users', icon: 'students' },
      { name: 'Instructors', path: '/admin/instructors', icon: 'profile' },
      { name: 'Academic terms', path: '/admin/terms', icon: 'terms' },
      { name: 'Course catalogue', path: '/admin/catalog', icon: 'catalog' },
      { name: 'Course offerings', path: '/admin/offerings', icon: 'dashboard' },
    ] : []),
    ...(['administrator', 'coordinator'].includes(user.role) ? [
      { name: 'Student profiles', path: base + '/students', icon: 'students' },
    ] : []),
    ...(user.role === 'advisor' && user.inAdvisingSystem ? [{ name: 'Advising students', path: '/advisor/students', icon: 'students' }] : []),
    ...(user.role === 'coordinator' ? [
      { name: 'Advisor management', path: '/advisors', icon: 'profile' },
      { name: 'Schedule groups', path: '/coordinator/groups', icon: 'terms' },
      { name: 'Assign students', path: '/coordinator/assign', icon: 'students' },
    ] : []),
    ...(user.role === 'student' ? [
      { name: 'My schedule', path: '/student/schedule', icon: 'terms' },
      { name: 'Registered courses', path: '/student/courses', icon: 'catalog' },
      { name: 'Wallet', path: '/wallet', icon: 'profile' },
      ...(user.studentType === 'Advising' ? [
        { name: 'Academic records', path: '/academic-records', icon: 'catalog' },
        { name: 'Scheduling preferences', path: '/scheduling-preferences', icon: 'dashboard' },
      ] : []),
      // Whole-schedule swaps are for normal students only (req 34).
      ...(user.studentType === 'Advising' ? [] : [{ name: 'Swap groups', path: '/student/swap-groups', icon: 'students' }]),
      // Only advising students have an advisor (req 15).
      ...(user.studentType === 'Advising' ? [{ name: 'My advisor', path: '/my-advisor', icon: 'profile' }] : []),
    ] : []),
  ]
  const accountLinks = [
    { name: 'Notifications', path: base + '/notifications', icon: 'notifications' },
    { name: 'My profile', path: base + '/profile', icon: 'profile' },
  ]
  const activeTitle = [...links, ...accountLinks].filter((link) => location.pathname === link.path || (link.path !== '/admin' && location.pathname.startsWith(link.path + '/'))).at(-1)?.name || 'Workspace'
  useEffect(() => { document.title = activeTitle + ' · GUC Portal' }, [activeTitle])
  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])
  const initials = user.fullName?.split(/\s+/).filter(Boolean).slice(0, 2).map((name) => name[0]).join('') || 'GU'
  const renderLink = (link) => <NavLink key={link.path} to={link.path} end={link.path === '/admin' || link.path === '/dashboard'} onClick={() => setMenuOpen(false)} className={({ isActive }) => 'portal-nav-link' + (isActive ? ' is-active' : '')}><PortalIcon name={link.icon} /><span>{link.name}</span></NavLink>

  return (
    <div className="portal-shell">
      {menuOpen && <button className="portal-overlay" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={'portal-sidebar' + (menuOpen ? ' is-open' : '')} aria-label="Main navigation">
        <Link to={homePathForUser(user)} className="portal-brand" onClick={() => setMenuOpen(false)}><span className="portal-brand-mark">G</span><span>GUC <strong>{admin ? 'Admin' : 'Portal'}</strong><small>University schedule management</small></span></Link>
        <nav className="portal-navigation"><p className="portal-nav-label">Workspace</p>{links.map(renderLink)}</nav>
        <div className="portal-sidebar-footer"><div className="portal-user"><span className="portal-avatar">{initials}</span><div><strong>{user.fullName}</strong><small>{roleLabel}</small></div></div><button className="portal-logout" onClick={() => { logout(); navigate('/login', { replace: true }) }}><PortalIcon name="logout" />Log out</button></div>
      </aside>
      <div className="portal-main">
        <header className="portal-topbar"><div className="portal-topbar-title"><button className="portal-menu-button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><PortalIcon name="menu" /></button><span className="portal-breadcrumb">{admin ? 'Admin portal' : roleLabel} <span>/</span> <strong>{activeTitle}</strong></span></div><div className="portal-topbar-actions"><NotificationBell /><Link className="portal-profile-link" to={base + '/profile'} aria-label="View my profile"><span className="portal-avatar">{initials}</span><span className="portal-profile-text"><strong>My profile</strong><small>{user.fullName}</small></span><PortalIcon name="arrow" /></Link></div></header>
        <main className="portal-content"><Outlet /></main>
      </div>
    </div>
  )
}
