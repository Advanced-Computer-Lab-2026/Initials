import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import AdvisorHistoryTable from '../components/AdvisorHistoryTable'
import Icon from '../components/Icon'
import { AccountStatus, ErrorNotice, Loading, PageHeader, ROLE_LABELS, initialsOf } from '../components/ui'
import CalendarConnectCard from '../components/CalendarConnectCard'
import './Profile.css'

const STUDENT_ROWS = [
  ['Student ID', (p) => p.studentId], ['Student type', (p) => p.studentType],
  ['Faculty', (p) => p.faculty], ['Major', (p) => p.major],
  ['Current semester', (p) => p.currentSemester], ['Academic standing', (p) => p.academicStanding],
  ['Advising reason', (p) => p.advisingReason],
]

export default function Profile() {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/auth/me', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setProfile(data.user ?? data); setError('') } })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  const isAdministrator = profile?.role === 'administrator'

  const studentRows = profile?.role === 'student'
    ? STUDENT_ROWS.map(([label, get]) => [label, get(profile)]).filter(([, value]) => value !== undefined && value !== null && value !== '')
    : []

  return (
    <div className={`page profile-page${isAdministrator ? ' profile-page--admin' : ''}`}>
      <PageHeader title="My profile" />

      {loading ? <Loading label="Loading your profile…" />
        : error ? <ErrorNotice error={error} title="Your profile could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : profile && (
        <div className="profile-sections">
          {isAdministrator ? <section className="panel admin-profile-account" aria-label="Account information">
            <div className="admin-profile-identity">
              <span className="avatar" aria-hidden="true">{initialsOf(profile.fullName)}</span>
              <div>
                <h2>{profile.fullName}</h2>
                <a className="admin-profile-email" href={`mailto:${profile.email}`}>
                  <Icon name="mail" /><span>{profile.email}</span>
                </a>
              </div>
            </div>
            <dl className="admin-profile-details">
              <div><dt>Role</dt><dd>{ROLE_LABELS[profile.role]}</dd></div>
              <div><dt>Account status</dt><dd><AccountStatus active={profile.isActive} /></dd></div>
            </dl>
          </section> : (
          <section className="panel profile-summary" aria-label="Account information">
            <div className="profile-summary-head">
              <div className="profile-identity">
                <span className="avatar avatar-lg" aria-hidden="true">{initialsOf(profile.fullName)}</span>
                <div><h2>{profile.fullName}</h2><p>{ROLE_LABELS[profile.role] || profile.role}</p></div>
              </div>
              <AccountStatus active={profile.isActive} />
            </div>
            <dl className="profile-account-details">
              <div><dt>GUC email</dt><dd><a href={`mailto:${profile.email}`}><Icon name="mail" />{profile.email}</a></dd></div>
              {profile.role === 'ta' && <div><dt>Advising access</dt><dd>{profile.inAdvisingSystem ? 'Advisor in the advising system' : 'Not enrolled in the advising system'}</dd></div>}
            </dl>
          </section>)}

          {profile.role === 'student' && <div className="profile-student-layout">
            <div className="profile-sections">
              <section className="panel">
                <div className="panel-header"><h2>Academic details</h2></div>
                <div className="panel-body">
                  <dl className="detail-grid profile-academics">{studentRows.map(([label, value]) =>
                    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                  )}</dl>
                </div>
                <div className="profile-schedule">
                  <dl><dt>Schedule status</dt><dd>{profile.scheduleStatus || 'Not available'}</dd></dl>
                  <Link to="/student/schedule" className="btn btn-secondary btn-sm">View my schedule<Icon name="chevron-right" /></Link>
                </div>
              </section>
              {profile.studentType === 'Advising' && <section className="panel">
                <div className="panel-header"><h2>Assigned advisor</h2></div>
                <div className="panel-body profile-advisor">
                  {profile.advisor?.fullName || profile.advisor?.email ? <>
                    <div><strong>{profile.advisor.fullName}</strong><p>{profile.advisor.email}</p></div>
                    {profile.advisor.email && <a className="btn btn-secondary btn-sm" href={`mailto:${profile.advisor.email}`}><Icon name="mail" />Email advisor</a>}
                  </> : <p className="muted">Your coordinator has not assigned an advisor yet.</p>}
                </div>
              </section>}
            </div>
            <CalendarConnectCard />
          </div>}
          {['ta', 'dr'].includes(profile.role) && (
            <section className="panel profile-teaching">
              <div className="panel-header"><h2>Teaching</h2></div>
              <div className="panel-body">
                <Link to="/teaching" className="profile-teaching-link">
                  <Icon name="book" /><span>My courses</span><Icon name="chevron-right" />
                </Link>
              </div>
            </section>
          )}

          {profile.role === 'ta' && (profile.inAdvisingSystem || profile.advisingHistory?.length > 0) && (
            <section className="panel">
              <div className="panel-header"><h2>Advising history</h2></div>
              <AdvisorHistoryTable history={profile.advisingHistory || []} emptyText="You haven’t been assigned any students yet." />
            </section>
          )}
          {!isAdministrator && <p className="profile-help"><Icon name="info" />Contact an administrator to correct your details.</p>}
        </div>
      )}
    </div>
  )
}
