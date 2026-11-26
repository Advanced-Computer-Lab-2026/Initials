import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { TermPicker } from './ScheduleLayout'
import { PageHeader } from './ui'
import Icon from '../../../components/Icon'
import '../pages/SwapWorkspace.css'

const views = [
  ['/student/swap-request', 'Request a swap', 'swap'],
  ['/student/swap-requests', 'Available swaps', 'search'],
  ['/student/my-swap-requests', 'My requests', 'records'],
]

export default function SwapLayout() {
  const { pathname } = useLocation()
  return <div className="swap-workspace">
    <PageHeader title="Schedule swaps" description="Compare tutorials and exchange your complete weekly schedule." />
    <div className="swap-workspace-bar">
      <nav className="swap-nav" aria-label="Schedule swaps">
        {views.map(([to, label, icon]) => <NavLink key={to} to={to} end
          className={({ isActive }) => isActive ? 'is-active' : ''}>
          <Icon name={icon} />{label}
        </NavLink>)}
      </nav>
      {!pathname.startsWith('/student/my-swap-requests') && <div className="swap-term-picker"><TermPicker /></div>}
    </div>
    <Outlet />
  </div>
}
