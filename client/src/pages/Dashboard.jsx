import { useAuth } from '../context/AuthContext'
import { Link } from 'react-router-dom'

export default function Dashboard() {
  const { user } = useAuth()

  return <section className="portal-page"><header className="portal-page-heading"><div><p className="portal-eyebrow">YOUR WORKSPACE</p><h1>Welcome, {user.fullName}</h1></div></header><div className="portal-module-grid">
    {user.role === 'coordinator' && <><Link className="portal-module" to="/advisors"><h3>Advisor management</h3><p>Manage advising membership, advisor history and student assignments.</p></Link><Link className="portal-module" to="/students"><h3>Student profiles</h3><p>Review students and their scheduling progress.</p></Link><Link className="portal-module" to="/coordinator/groups"><h3>Schedule groups</h3><p>Build standard schedule groups and assign normal students to them.</p></Link></>}
    {user.role === 'advisor' && user.inAdvisingSystem && <Link className="portal-module" to="/advisor/students"><h3>Advising students</h3><p>Search, filter and review every advising student and their progress.</p></Link>}
    {user.role === 'advisor' && <Link className="portal-module" to="/profile"><h3>My profile</h3><p>Your account details and the students you have advised.</p></Link>}
    {user.role === 'student' && <><Link className="portal-module" to="/student/schedule"><h3>My schedule</h3><p>View, print or download your weekly schedule.</p></Link><Link className="portal-module" to="/wallet"><h3>Wallet</h3><p>View your balance and transaction history.</p></Link></>}
    {user.role === 'student' && user.studentType === 'Advising' && <><Link className="portal-module" to="/academic-records"><h3>Academic records</h3><p>Review course progress and yearly transcripts.</p></Link><Link className="portal-module" to="/scheduling-preferences"><h3>Scheduling preferences</h3><p>Record preferred days, times and groups.</p></Link></>}
    {user.role === 'student' && user.studentType === 'Advising' && <Link className="portal-module" to="/my-advisor"><h3>My advisor</h3><p>View your assigned advisor and contact details.</p></Link>}
  </div>
    {user.role === 'advisor' && !user.inAdvisingSystem && <div className="portal-card portal-state" role="status">You are not currently in the advising system, so advising pages are unavailable. A coordinator can add you back.</div>}
  </section>
}
