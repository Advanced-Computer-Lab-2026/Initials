import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { navigationFor } from '../navigation'
import Icon from './Icon'
import NotificationCenter from './NotificationCenter'
import ThemeToggle from './ThemeToggle'
import { ROLE_LABELS, initialsOf } from './ui'

// The frame around every signed-in page: sidebar navigation, top bar and the page itself.
export default function AppShell() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const { home, groups, account } = navigationFor(user)
  const profilePath = account[1].path

  const allLinks = [home, ...groups.flatMap((group) => group.items), ...account]
  const pageTitle = allLinks
    .filter((link) => location.pathname === link.path || (link !== home && location.pathname.startsWith(link.path + '/')))
    .at(-1)?.name

  // Pages outside the menu (a course's progress, one student) keep the plain product name.
  useEffect(() => { document.title = pageTitle ? pageTitle + ' · GUC Portal' : 'GUC Portal' }, [pageTitle])

  // The mobile menu closes on Escape.
  useEffect(() => {
    if (!menuOpen) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  const renderLink = (link) => (
    <NavLink key={link.path} to={link.path} end={link === home} className="nav-link" onClick={() => setMenuOpen(false)}>
      <Icon name={link.icon} />
      {link.name}
    </NavLink>
  )

  return (
    <div className="app-shell">
      {menuOpen && <button type="button" className="app-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      <aside className={'app-sidebar' + (menuOpen ? ' is-open' : '')}>
        <Link to={home.path} className="app-brand" onClick={() => setMenuOpen(false)}>
          <span className="app-brand-mark" aria-hidden="true">GUC</span>
          <span>
            <span className="app-brand-name">GUC Portal</span>
            <span className="app-brand-role">{ROLE_LABELS[user.role]}</span>
          </span>
        </Link>

        <nav className="app-nav" aria-label="Main">
          <div className="nav-group">{renderLink(home)}</div>
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-group-label">{group.label}</p>
              {group.items.map(renderLink)}
            </div>
          ))}
          <div className="nav-group">
            <p className="nav-group-label">Account</p>
            {account.map(renderLink)}
          </div>
        </nav>

        <div className="app-sidebar-footer">
          <span className="avatar" aria-hidden="true">{initialsOf(user.fullName)}</span>
          <div className="app-sidebar-user">
            <strong>{user.fullName}</strong>
            <small>{user.email}</small>
          </div>
          <button type="button" className="icon-button" aria-label="Sign out" title="Sign out" onClick={signOut}>
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="app-topbar-title">
            <button type="button" className="icon-button app-menu-button" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <Icon name="menu" />
            </button>
            <span>{pageTitle || 'GUC Portal'}</span>
          </div>
          <div className="app-topbar-actions">
            <ThemeToggle />
            <NotificationCenter />
            <Link to={profilePath} className="icon-button" aria-label="My profile" title="My profile">
              <Icon name="user" />
            </Link>
          </div>
        </header>
        <main className="app-content"><Outlet /></main>
      </div>
    </div>
  )
}
