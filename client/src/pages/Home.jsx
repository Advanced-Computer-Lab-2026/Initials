import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { navigationFor } from '../navigation'
import Icon from '../components/Icon'
import { AccountStatus, PageHeader, ROLE_LABELS, initialsOf } from '../components/ui'

const INTRO = {
  administrator: 'Set up the term, keep the catalog current and manage who can sign in.',
  coordinator: 'Build schedule groups, place students and manage the advising team.',
  ta: 'The courses you teach, and your advising students if you are an advisor.',
  dr: 'The courses you teach and the sessions you give.',
  student: 'Your schedule, courses and records for the term.',
}

// The landing page for every role: the same destinations as the sidebar, with a line on what each one is for.
export default function Home() {
  const { user } = useAuth()
  const { groups, account } = navigationFor(user)
  const firstName = user.fullName?.split(/\s+/)[0]

  // Only the details the signed-in account actually has are listed.
  const details = [
    ['Role', ROLE_LABELS[user.role]],
    ['Advisor', user.role === 'ta' ? (user.inAdvisingSystem ? 'Yes' : 'No') : undefined],
    ['Student ID', user.studentId],
    ['Student type', user.studentType],
    ['Major', user.major],
    ['Current semester', user.currentSemester],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '')

  return (
    <div className="page">
      <PageHeader title={firstName ? `Welcome back, ${firstName}` : 'Welcome back'} description={INTRO[user.role]} />

      <div className="home-grid">
        <div className="stack">
          {[...groups, { label: 'Account', items: account }].map((group) => (
            <section className="panel" key={group.label} aria-labelledby={`home-${group.label}`}>
              <div className="panel-header"><h2 id={`home-${group.label}`}>{group.label}</h2></div>
              <ul className="link-list">
                {group.items.map((item) => (
                  <li key={item.path}>
                    <Link to={item.path} className="link-row">
                      <Icon name={item.icon} />
                      <span><strong>{item.name}</strong><span>{item.description}</span></span>
                      <Icon name="chevron-right" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <aside className="panel" aria-label="Your account">
          <div className="panel-body stack">
            <div className="identity">
              <span className="avatar avatar-lg" aria-hidden="true">{initialsOf(user.fullName)}</span>
              <div className="identity-text"><h2>{user.fullName}</h2><p>{user.email}</p></div>
            </div>
            <dl className="detail-grid">
              {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              {user.isActive !== undefined && <div><dt>Account</dt><dd><AccountStatus active={user.isActive} /></dd></div>}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  )
}
