import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import PortalIcon from '../../components/PortalIcon'

const modules = [
  { title: 'Instructors', path: '/admin/instructors', icon: 'profile', description: 'Browse teaching staff, their courses and majors.', section: 'People management' },
  { title: 'Academic terms', path: '/admin/terms', icon: 'terms', description: 'Manage academic years, teaching dates and registration deadlines.', section: 'Academic management' },
  { title: 'Course catalogue', path: '/admin/catalog', icon: 'catalog', description: 'Maintain courses, credit hours, prerequisites and offering seasons.', section: 'Academic management' },
  { title: 'Course offerings', path: '/admin/offerings', icon: 'dashboard', description: 'Organize term offerings and their lecture, tutorial and lab slots.', section: 'Academic management' },
  { title: 'All users', path: '/admin/users', icon: 'profile', description: 'Manage university accounts and activate or deactivate login access.', section: 'People management' },
  { title: 'Student profiles', path: '/admin/students', icon: 'students', description: 'View all students, combine filters and follow scheduling progress.', section: 'People management' },
]
export default function AdminDashboard() {
  const { user } = useAuth()
  return <div className="portal-page">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">ADMINISTRATOR WORKSPACE</p><h1>Welcome back, {user.fullName?.split(' ')[0] || 'Administrator'}</h1><p>Manage the academic term and keep student scheduling moving.</p></div><span className="portal-role-badge">Administrator</span></header>
    {['Academic management', 'People management'].map((section) => <section className="portal-dashboard-section" key={section}><h2>{section}</h2><div className="portal-module-grid">{modules.filter((module) => module.section === section).map((module) => <Link key={module.path} to={module.path} className="portal-module"><span className="portal-module-icon"><PortalIcon name={module.icon} /></span><div><h3>{module.title}</h3><p>{module.description}</p></div><span className="portal-module-action">Open {module.title.toLowerCase()}<PortalIcon name="arrow" /></span></Link>)}</div></section>)}
  </div>
}
