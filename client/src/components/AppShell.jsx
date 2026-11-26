import { Suspense } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { navigationFor } from '../navigation'
import Icon from './Icon'
import NotificationCenter from './NotificationCenter'
import ThemeToggle from './ThemeToggle'
import PageFinder from './PageFinder'
import { ROLE_LABELS, initialsOf } from './ui'
import { buildBreadcrumbs } from './breadcrumbs'
import './Breadcrumbs.css'

const matches = (pathname, link, home) => pathname === link.path || (link !== home && pathname.startsWith(link.path + '/'))

export default function AppShell() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [detailTrail, setDetailTrail] = useState(null)
  const menuTrigger = useRef(null)
  const closeButton = useRef(null)
  const { home, groups, account } = navigationFor(user)
  const profilePath = account[1].path

  const allLinks = [home, ...groups.flatMap((group) => group.items), ...account]
  const current = allLinks.filter((link) => matches(location.pathname, link, home)).at(-1)
  const breadcrumbs = detailTrail?.pathname === location.pathname
    ? [{ label: 'Home', to: home.path }, ...detailTrail.items]
    : buildBreadcrumbs(location.pathname, user)
  const pageTitle = current?.name
  const currentSection = groups.find((group) => group.items.some((link) => matches(location.pathname, link, home)))?.label
  const [openGroup, setOpenGroup] = useState(currentSection || groups[0]?.label)

  useEffect(() => { document.title = pageTitle ? pageTitle + ' · GUC Portal' : 'GUC Portal' }, [pageTitle])

  useEffect(() => {
    if (currentSection) setOpenGroup(currentSection)
  }, [currentSection])

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  function closeMenu() {
    setMenuOpen(false)
    requestAnimationFrame(() => menuTrigger.current?.focus())
  }

  useEffect(() => {
    if (!menuOpen) return
    closeButton.current?.focus()
    const desktop = window.matchMedia('(min-width: 901px)')
    const onResize = () => { if (desktop.matches) setMenuOpen(false) }
    desktop.addEventListener('change', onResize)
    return () => desktop.removeEventListener('change', onResize)
  }, [menuOpen])

  const renderLink = (link) => (
    <NavLink
      key={link.path}
      to={link.path}
      end={link === home}
      className="nav-link"
      aria-label={link.name}
      title={link.description}
      onClick={() => setMenuOpen(false)}
    >
      <Icon name={link.icon} />
      <span>{link.name}</span>
    </NavLink>
  )

  return (
    <div className="app-shell">
      <a className="skip-content" href="#portal-content">Skip to content</a>
      {menuOpen && <button className="app-scrim" type="button" tabIndex={-1} aria-label="Close navigation" onClick={closeMenu} />}
      <aside id="workspace-navigation" className={'app-sidebar' + (menuOpen ? ' is-open' : '')} onKeyDown={event => { if (menuOpen && event.key === 'Escape') closeMenu() }}>
        {menuOpen && <button type="button" ref={closeButton} className="icon-button drawer-close" aria-label="Close navigation" onClick={closeMenu}><Icon name="close" /></button>}
        <nav className="app-nav" aria-label="Main navigation">
          <div className="nav-group">{renderLink(home)}</div>
          {groups.map((group) => {
            const open = openGroup === group.label
            const sectionId = `sidebar-group-${group.label.replace(/\W+/g, '-').toLowerCase()}`
            return (
              <section className="nav-group" key={group.label}>
                <button type="button" className={'nav-group-toggle' + (currentSection === group.label ? ' is-current' : '')} aria-expanded={open} aria-controls={sectionId} title={group.label} onClick={() => setOpenGroup(open ? null : group.label)}>
                  <Icon name={group.items[0]?.icon || 'grid'} />
                  <span>{group.label}</span>
                  <Icon name="chevron-right" />
                </button>
                <div className="nav-group-items" id={sectionId} hidden={!open}>{group.items.map(renderLink)}</div>
              </section>
            )
          })}
        </nav>
        <div className="app-sidebar-footer">
          <button type="button" className="nav-link sidebar-signout" aria-label="Sign out" title="Sign out" onClick={signOut}><Icon name="logout" /><span>Sign out</span></button>
        </div>
      </aside>
      <div className="app-main" inert={menuOpen}>
        <header className="app-topbar">
          <div className="app-topbar-start">
            <button type="button" ref={menuTrigger} className="icon-button app-menu-button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-navigation" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
            <nav className="app-trail" aria-label="Breadcrumb">
              <ol>{breadcrumbs.map((item, index) => <li key={item.to || item.label}>
                {index === breadcrumbs.length - 1
                  ? <span aria-current="page">{item.label}</span>
                  : <Link to={item.to} state={item.state}>{item.label}</Link>}
              </li>)}</ol>
            </nav>
          </div>
          <div className="app-topbar-actions">
            <PageFinder groups={[{ label: 'Workspace', items: [home] }, ...groups, { label: 'Account', items: account }]} />
            <ThemeToggle />
            <NotificationCenter />
            <Link to={profilePath} className="app-user" title="My profile">
              <span className="avatar" aria-hidden="true">{initialsOf(user.fullName)}</span>
              <span className="app-user-text"><strong>{user.fullName}</strong><small>{ROLE_LABELS[user.role]}</small></span>
            </Link>
          </div>
        </header>
        <main className="app-content" id="portal-content" tabIndex={-1}><Suspense fallback={<div className="state" role="status">Loading page?</div>}><Outlet context={{ setBreadcrumbs: setDetailTrail }} /></Suspense></main>
      </div>
    </div>
  )
}
