import { useEffect, useState } from 'react'
import api from '../api/axios'
import AdvisorHistoryTable from '../components/AdvisorHistoryTable'

// Requirement 4: what a student sees about themselves. A row with no value is left out.
const STUDENT_ROWS = [
  ['Student ID', (p) => p.studentId], ['Student type', (p) => p.studentType],
  ['Faculty', (p) => p.faculty], ['Major', (p) => p.major],
  ['Current semester', (p) => p.currentSemester], ['Academic standing', (p) => p.academicStanding],
  // Only advising students have an advisor, so only they get this row.
  ['Assigned advisor', (p) => p.studentType !== 'Advising' ? '' : p.advisor?.fullName ? `${p.advisor.fullName} (${p.advisor.email})` : 'Not assigned yet'],
  ['Advising reason', (p) => p.advisingReason],
  ['Schedule status', (p) => p.scheduleStatus],
]
const roleLabel = (role) => ({ administrator: 'Administrator', coordinator: 'Coordinator', advisor: 'Advisor', student: 'Student' }[role] || role)

export default function Profile() {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    api.get('/auth/me').then(({ data }) => { if (!cancelled) setProfile(data.user ?? data) })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || 'Could not load your profile.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])
  const studentRows = profile?.role === 'student' ? STUDENT_ROWS.map(([label, get]) => [label, get(profile)]).filter(([, value]) => value !== undefined && value !== null && value !== '') : []
  const initials = profile?.fullName?.split(/\s+/).filter(Boolean).slice(0, 2).map((name) => name[0]).join('') || 'GU'
  const fields = profile ? [['Full name', profile.fullName], ['GUC email', profile.email], ['Role', roleLabel(profile.role)], ['Account status', profile.isActive ? 'Active' : 'Inactive']] : []
  return <div className="portal-page">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">MY ACCOUNT</p><h1>My profile</h1><p>Your university identity and account information.</p></div></header>
    {loading && <div className="portal-card portal-state" role="status">Loading your profile…</div>}
    {error && <p className="portal-error" role="alert">{error}</p>}
    {profile && <article className="portal-card"><header className="profile-hero"><span className="portal-avatar">{initials}</span><div><h2>{profile.fullName}</h2><p>{profile.email}</p></div><span className="profile-status">{profile.isActive ? 'Active account' : 'Inactive account'}</span></header><section className="profile-section"><h3>Account details</h3><dl className="profile-fields">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl></section>{studentRows.length > 0 && <section className="profile-section"><h3>Academic information</h3><dl className="profile-fields">{studentRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}{profile.role === 'advisor' && <section className="profile-section"><h3>Advising history</h3><AdvisorHistoryTable history={profile.advisingHistory || []} emptyText="You have not been assigned any students yet." /></section>}</article>}
  </div>
}
