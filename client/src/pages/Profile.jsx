import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import AdvisorHistoryTable from '../components/AdvisorHistoryTable'
import { AccountStatus, ErrorNotice, Loading, PageHeader, ROLE_LABELS, initialsOf } from '../components/ui'
import CalendarConnectCard from '../components/CalendarConnectCard'

// Requirement 4: what a student sees about themselves. A row with no value is left out.
const STUDENT_ROWS = [
  ['Student ID', (p) => p.studentId], ['Student type', (p) => p.studentType],
  ['Faculty', (p) => p.faculty], ['Major', (p) => p.major],
  ['Current semester', (p) => p.currentSemester], ['Academic standing', (p) => p.academicStanding],
  // Only advising students have an advisor, so only they get this row.
  ['Advisor', (p) => p.studentType !== 'Advising' ? '' : p.advisor?.fullName ? `${p.advisor.fullName} (${p.advisor.email})` : 'Not assigned yet'],
  ['Advising reason', (p) => p.advisingReason],
  ['Schedule status', (p) => p.scheduleStatus],
]

export default function Profile() {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    api.get('/auth/me').then(({ data }) => { if (!cancelled) { setProfile(data.user ?? data); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reload])

  const studentRows = profile?.role === 'student'
    ? STUDENT_ROWS.map(([label, get]) => [label, get(profile)]).filter(([, value]) => value !== undefined && value !== null && value !== '')
    : []

  return (
    <div className="page page-narrow">
      <PageHeader title="My profile" description="Your account details as the university holds them. Contact an administrator if something is wrong." />

      {loading && <Loading label="Loading your profile…" />}
      {error && <ErrorNotice error={error} title="Your profile could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />}

      {profile && (
        <div className="stack">
          <section className="panel">
            <div className="panel-body stack">
              <div className="identity">
                <span className="avatar avatar-lg" aria-hidden="true">{initialsOf(profile.fullName)}</span>
                <div className="identity-text"><h2>{profile.fullName}</h2><p>{profile.email}</p></div>
                <AccountStatus active={profile.isActive} />
              </div>
              <dl className="detail-grid">
                <div><dt>Full name</dt><dd>{profile.fullName || 'Not recorded'}</dd></div>
                <div><dt>GUC email</dt><dd>{profile.email}</dd></div>
                <div><dt>Role</dt><dd>{ROLE_LABELS[profile.role] || profile.role}</dd></div>
                {profile.role === 'ta' && <div><dt>Advisor</dt><dd>{profile.inAdvisingSystem ? 'Yes' : 'No'}</dd></div>}
              </dl>
            </div>
          </section>

          {studentRows.length > 0 && (
            <section className="panel">
              <div className="panel-header"><h2>Academic details</h2></div>
              <div className="panel-body">
                <dl className="detail-grid">{studentRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
              </div>
            </section>
          )}
          {profile.role === 'student' && <CalendarConnectCard />}
          {['ta', 'dr'].includes(profile.role) && (
            <section className="panel">
              <div className="panel-header">
                <div><h2>Teaching</h2><p>The courses you are on and the sessions you teach.</p></div>
                <Link to="/teaching" className="btn btn-secondary">Open my courses</Link>
              </div>
            </section>
          )}

          {/* Kept for every teaching assistant who has ever advised, whether or not they still do. */}
          {profile.role === 'ta' && (profile.inAdvisingSystem || profile.advisingHistory?.length > 0) && (
            <section className="panel">
              <div className="panel-header"><div><h2>Advising history</h2><p>Every student you have advised, current and past.</p></div></div>
              <AdvisorHistoryTable history={profile.advisingHistory || []} emptyText="You haven’t been assigned any students yet." />
            </section>
          )}
        </div>
      )}
    </div>
  )
}
