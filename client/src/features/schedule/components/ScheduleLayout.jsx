import { Link, NavLink, Outlet } from 'react-router'
import { DevSessionProvider } from '../DevSessionContext'
import DevBar from './DevBar'

const NAV = [
  {
    heading: 'Student',
    links: [
      { to: '/student/schedule', label: 'My schedule' },
      { to: '/student/courses', label: 'Registered courses' },
      { to: '/student/swap-groups', label: 'Swap groups' },
    ],
  },
  {
    heading: 'Coordinator',
    links: [
      { to: '/coordinator/groups', label: 'Groups and tutorials' },
      { to: '/coordinator/assign', label: 'Assign tutorials' },
    ],
  },
];

function navClass({ isActive }) {
  return `rounded-md px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-brand text-white' : 'text-muted hover:bg-brand-soft hover:text-brand'
  }`;
}

export default function ScheduleLayout() {
  return (
    <DevSessionProvider>
      <div className="min-h-screen">
        <div className="print:hidden">
          <DevBar />
        </div>

        <header className="border-b border-line bg-white print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-10 gap-y-3 px-4 py-4 sm:px-6">
            <Link to="/student/schedule" className="text-lg font-bold tracking-tight text-brand">
              GUC Scheduling
            </Link>

            <nav aria-label="Main" className="flex flex-wrap gap-x-8 gap-y-2">
              {NAV.map((section) => (
                <div key={section.heading} className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs font-medium text-muted/80">{section.heading}</span>
                  {section.links.map((link) => (
                    <NavLink key={link.to} to={link.to} className={navClass}>
                      {link.label}
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>
    </DevSessionProvider>
  );
}
