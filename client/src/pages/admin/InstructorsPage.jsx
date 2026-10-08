import { useEffect, useState } from 'react'
import api from '../../api/axios'

export default function InstructorsPage() {
  const [instructors, setInstructors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.get('/instructors', { signal: controller.signal }).then(({ data }) => setInstructors(data))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not load instructors.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])
  const term = search.trim().toLowerCase()
  const visible = instructors.filter((item) => [item.fullName, item.email, ...item.courseNames, ...item.majors].some((value) => value.toLowerCase().includes(term)))
  return <section className="portal-page">
    <header className="portal-page-heading"><div><p className="portal-eyebrow">TEACHING STAFF</p><h1>Instructors</h1><p>Browse instructors, the courses they teach and their majors.</p></div><span className="portal-role-badge">{instructors.length} instructors</span></header>
    <div className="users-toolbar"><label className="users-search"><input type="search" aria-label="Search instructors" placeholder="Search instructor, course or major" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
    {error && <p className="portal-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading instructors…</p> : !error && <div className="portal-card users-table-wrap"><table className="users-table instructor-table"><thead><tr><th>Instructor</th><th>Courses</th><th>Majors</th></tr></thead><tbody>{visible.map((item) => <tr key={item._id}><td><strong>{item.fullName}</strong><small>{item.email}</small></td><td><div className="instructor-tags">{item.courseNames.map((name) => <span key={name}>{name}</span>)}</div></td><td><div className="instructor-tags">{item.majors.map((major) => <span key={major}>{major}</span>)}</div></td></tr>)}</tbody></table>{visible.length === 0 && <p className="portal-state">No instructors available</p>}</div>}
  </section>
}
