import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import PortalIcon from '../../components/PortalIcon'

const modules = [
  { title: 'Academic terms', path: '/admin/terms', icon: 'terms', description: 'Manage academic years, teaching dates and registration deadlines.', section: 'Academic management' },
  { title: 'Course catalogue', path: '/admin/catalog', icon: 'catalog', description: 'Maintain courses, credit hours, prerequisites and offering seasons.', section: 'Academic management' },
  { title: 'Course offerings', path: '/admin/offerings', icon: 'dashboard', description: 'Organize term offerings and their lecture, tutorial and lab slots.', section: 'Academic management' },
  { title: 'Student workflows', path: '/admin/students', icon: 'students', description: 'View all students, combine filters and follow scheduling progress.', section: 'Student management' },
  { title: 'Student search', path: '/admin/student-search', icon: 'search', description: 'Find a student by ID, full name or GUC email and open their details.', section: 'Student management' },
  { title: 'Notifications', path: '/admin/notifications', icon: 'notifications', description: 'Review your latest updates and manage unread notifications.', section: 'My account' },
  { title: 'My profile', path: '/admin/profile', icon: 'profile', description: 'View your account information and university contact details.', section: 'My account' },
]
export default function AdminDashboard() {
  const { user } = useAuth()
  return <div className="portal-page">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">ADMINISTRATOR WORKSPACE</p><h1>Welcome back, {user.fullName?.split(' ')[0] || 'Administrator'}</h1><p>Manage the academic term and keep student scheduling moving.</p></div><span className="portal-role-badge">Administrator</span></header>
    {['Academic management', 'Student management', 'My account'].map((section) => <section className="portal-dashboard-section" key={section}><h2>{section}</h2><div className="portal-module-grid">{modules.filter((module) => module.section === section).map((module) => <Link key={module.path} to={module.path} className="portal-module"><span className="portal-module-icon"><PortalIcon name={module.icon} /></span><div><h3>{module.title}</h3><p>{module.description}</p></div><span className="portal-module-action">Open {module.title.toLowerCase()}<PortalIcon name="arrow" /></span></Link>)}</div></section>)}
  </div>
}
