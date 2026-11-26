import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { TermPicker } from './ScheduleLayout'
import { PageHeader } from './ui'

const views = [
  ['/student/swap-request', 'Request a swap'],
  ['/student/swap-requests', 'Available swaps'],
  ['/student/my-swap-requests', 'My requests'],
]

export default function SwapLayout() {
  const { pathname } = useLocation()
  return <>
    <PageHeader title="Tutorial swaps" />
    <nav className="tabs mb-4" aria-label="Tutorial swaps">
      {views.map(([to, label]) => <NavLink key={to} to={to} end
        className={({ isActive }) => `shrink-0 px-3 py-2 border-b-2 font-semibold ${isActive ? 'border-brand text-brand' : 'border-transparent text-muted'}`}>
        {label}
      </NavLink>)}
    </nav>
    {!pathname.startsWith('/student/my-swap-requests') && <div className="mb-4"><TermPicker /></div>}
    <Outlet />
  </>
}
