import { Suspense } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { navigationFor } from '../navigation'
import Icon from './Icon'
import NotificationCenter from './NotificationCenter'
import ThemeToggle from './ThemeToggle'
import PageFinder from './PageFinder'
import { Loading, ROLE_LABELS, initialsOf } from './ui'
import PageErrorBoundary from './PageErrorBoundary'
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
  const content = useRef(null)
  const restoreMenuFocus = useRef(false)
  const { home, groups, account } = navigationFor(user)
  const profilePath = account[1].path

  const allLinks = [home, ...groups.flatMap((group) => group.items), ...account]
  const pathname = location.pathname.replace(/\/$/, '').toLowerCase()
  const current = allLinks.reduce((best, link) =>
    matches(pathname, link, home) && (!best || link.path.length > best.path.length) ? link : best, null)
  const breadcrumbs = detailTrail?.pathname === location.pathname
    ? [{ label: 'Home', to: home.path }, ...detailTrail.items]
    : buildBreadcrumbs(location.pathname, user)
  const pageTitle = breadcrumbs.at(-1)?.label || current?.name
  const currentSection = groups.find((group) => group.items.includes(current))?.label
  const [openGroup, setOpenGroup] = useState(currentSection || groups[0]?.label)

  useEffect(() => { document.title = pageTitle ? pageTitle + ' · GUC Portal' : 'GUC Portal' }, [pageTitle])

  useEffect(() => {
    if (currentSection) setOpenGroup(currentSection)
  }, [currentSection])

  useEffect(() => {
    if (location.hash) return
    window.scrollTo({ top: 0, behavior: 'instant' })
    content.current?.focus({ preventScroll: true })
  }, [location.pathname, location.hash])

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  function closeMenu() {
    restoreMenuFocus.current = true
    setMenuOpen(false)
  }

  function handleMenuKeys(event) {
    if (!menuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
    }
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll('a[href], button:not(:disabled)')]
      .filter(element => element.getClientRects().length > 0)
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  useEffect(() => {
    if (!menuOpen) {
      if (restoreMenuFocus.current) menuTrigger.current?.focus()
      restoreMenuFocus.current = false
      return
    }
    closeButton.current?.focus()
    const desktop = window.matchMedia('(min-width: 901px)')
    const onResize = () => { if (desktop.matches) setMenuOpen(false) }
    desktop.addEventListener('change', onResize)
    return () => desktop.removeEventListener('change', onResize)
  }, [menuOpen])

  const renderLink = (link) => (
    <Link
      key={link.path}
      to={link.path}
      aria-current={link === current ? 'page' : undefined}
      className="nav-link"
      aria-label={link.name}
      title={link.description}
      onClick={() => setMenuOpen(false)}
    >
      <Icon name={link.icon} />
      <span>{link.name}</span>
    </Link>
  )

  return (
    <div className="app-shell">
      <a className="skip-content" href="#portal-content">Skip to content</a>
      {menuOpen && <button className="app-scrim" type="button" tabIndex={-1} aria-label="Close navigation" onClick={closeMenu} />}
      <aside id="workspace-navigation" className={'app-sidebar' + (menuOpen ? ' is-open' : '')} onKeyDown={handleMenuKeys}>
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
        <main ref={content} className="app-content" id="portal-content" tabIndex={-1}>
          <PageErrorBoundary key={location.pathname} homeTo={home.path}>
            <Suspense fallback={<Loading label="Loading page…" />}><Outlet context={{ setBreadcrumbs: setDetailTrail }} /></Suspense>
          </PageErrorBoundary>
        </main>
      </div>
    </div>
  )
}
