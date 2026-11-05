import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'

export default function InstructorsPage() {
  const [instructors, setInstructors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.get('/instructors', { signal: controller.signal }).then(({ data }) => setInstructors(data))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const term = search.trim().toLowerCase()
  const visible = instructors.filter((item) => [item.fullName, item.email, ...item.courseNames, ...item.majors].some((value) => value.toLowerCase().includes(term)))

  return (
    <div className="page">
      <PageHeader title="Instructors" description="Who teaches which courses, and for which majors." />

      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input type="search" aria-label="Search instructors" placeholder="Search by instructor, course or major" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {loading ? <Loading label="Loading instructors…" />
        : error ? <ErrorNotice error={error} title="Instructors could not be loaded" />
        : visible.length === 0 ? (
          <EmptyState title={instructors.length === 0 ? 'No instructors yet' : 'No instructors match your search'}>
            {instructors.length === 0 ? 'Instructors appear here once they are added.' : 'Try a different name, course or major.'}
          </EmptyState>
        ) : (
          <DataTable>
            <thead><tr><th scope="col">Instructor</th><th scope="col">Courses</th><th scope="col">Majors</th></tr></thead>
            <tbody>{visible.map((item) => (
              <tr key={item._id}>
                <td><span className="cell-title">{item.fullName}</span><span className="cell-sub">{item.email}</span></td>
                <td><ul className="tag-list">{item.courseNames.map((name) => <li key={name}><Badge plain>{name}</Badge></li>)}</ul></td>
                <td><ul className="tag-list">{item.majors.map((major) => <li key={major}><Badge plain>{major}</Badge></li>)}</ul></td>
              </tr>
            ))}</tbody>
          </DataTable>
        )}
    </div>
  )
}
