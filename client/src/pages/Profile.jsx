import { useEffect, useState } from 'react'
import api from '../api/axios'

const cardStyle = {
  maxWidth: 480,
  padding: '24px 20px',
  backgroundColor: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: 12,
  color: 'var(--text)',
}

const rowStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: 8,
  padding: '10px 0',
  borderBottom: '1px solid var(--border)',
}

const labelStyle = { color: 'var(--text-muted)' }

const STUDENT_ROWS = [
  ['Student ID', (p) => p.studentId],
  ['Student type', (p) => p.studentType],
  ['Major', (p) => p.major],
  ['Current semester', (p) => p.currentSemester],
  ['Academic standing', (p) => p.academicStanding],
  ['Advisor', (p) => p.advisor?.fullName],
  ['Schedule status', (p) => p.scheduleStatus],
]

function Row({ label, value }) {
  return (
    <div style={rowStyle}>
      <span style={labelStyle}>{label}</span>
      <span>{value}</span>
    </div>
  )
}

export default function Profile() {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      try {
        const { data } = await api.get('/auth/profile')
        if (!cancelled) setProfile(data.user ?? data)
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Could not load your profile.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadProfile()
    return () => {
      cancelled = true
    }
  }, [])

  if (loading) {
    return <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
  }

  if (error) {
    return (
      <p
        role="alert"
        style={{
          maxWidth: 480,
          margin: 0,
          padding: '10px 12px',
          color: 'var(--danger)',
          backgroundColor: 'var(--bg-input)',
          border: '1px solid var(--danger)',
          borderRadius: 8,
        }}
      >
        {error}
      </p>
    )
  }

  const studentRows =
    profile.role === 'student'
      ? STUDENT_ROWS.map(([label, get]) => [label, get(profile)]).filter(
          ([, value]) => value !== undefined && value !== null && value !== ''
        )
      : []

  return (
    <section style={cardStyle}>
      <h1 style={{ margin: '0 0 12px', fontSize: '1.5rem' }}>Profile</h1>
      <Row label="Name" value={profile.fullName} />
      <Row label="Email" value={profile.email} />
      <Row label="Role" value={profile.role} />
      {studentRows.map(([label, value]) => (
        <Row key={label} label={label} value={value} />
      ))}
    </section>
  )
}
