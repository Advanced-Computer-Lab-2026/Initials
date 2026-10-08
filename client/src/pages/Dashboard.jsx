import { useAuth } from '../context/AuthContext'
import { Link } from 'react-router-dom'

export default function Dashboard() {
  const { user } = useAuth()

  return <section className="portal-page"><header className="portal-page-heading"><div><p className="portal-eyebrow">YOUR WORKSPACE</p><h1>Welcome, {user.fullName}</h1></div></header><div className="portal-module-grid">
    {user.role === 'coordinator' && <><Link className="portal-module" to="/advisors"><h3>Advisor management</h3><p>Review advisor history and manage student assignments.</p></Link><Link className="portal-module" to="/students"><h3>Student profiles</h3><p>Review students and their scheduling progress.</p></Link></>}
    {user.role === 'student' && <Link className="portal-module" to="/my-advisor"><h3>My advisor</h3><p>View your assigned advisor and contact details.</p></Link>}
  </div></section>
}
