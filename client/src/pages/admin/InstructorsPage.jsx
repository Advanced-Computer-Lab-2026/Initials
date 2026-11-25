import { useEffect, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import { Badge, EmptyState, ErrorNotice, Loading, PageHeader } from '../../components/ui'

export default function InstructorsPage() {
  const [instructors, setInstructors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [staffType, setStaffType] = useState('')
  const [major, setMajor] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.get('/instructors', { signal: controller.signal }).then(({ data }) => setInstructors(data))
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.data?.message || 'Check your connection and try again.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  const term = search.trim().toLowerCase()
  const visible = instructors.filter(item => (!staffType || item.staffType === staffType) &&
    (!major || item.majors.includes(major)) &&
    [item.fullName, item.email, ...item.courseNames, ...item.majors].some(value => value.toLowerCase().includes(term)))
  const majors = [...new Set(instructors.flatMap(item => item.majors))].sort()

  return (
    <div className="page">
      <PageHeader title="Instructors" />

      <FilterBar search={search} onSearch={setSearch} searchLabel="Search instructors"
        placeholder="Search by instructor, course or major" fields={[
          { key: 'staffType', label: 'Staff type', value: staffType, all: 'All teaching staff', options: [
            { value: 'dr', text: 'Doctors' }, { value: 'ta', text: 'Teaching assistants' },
          ] },
          { key: 'major', label: 'Major', value: major, all: 'All majors', options: majors.map(value => ({ value, text: value })) },
        ]} onChange={(key, value) => key === 'staffType' ? setStaffType(value) : setMajor(value)}
        onClear={() => { setSearch(''); setStaffType(''); setMajor('') }} />

      {loading ? <Loading label="Loading instructors…" />
        : error ? <ErrorNotice error={error} title="Instructors could not be loaded" />
        : visible.length === 0 ? (
          <EmptyState title={instructors.length === 0 ? 'No instructors yet' : 'No instructors match your search'}>
            {instructors.length === 0 ? 'Instructors appear here once they are added.' : 'Try a different name, course or major.'}
          </EmptyState>
        ) : (
          <DataTable layout="list">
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
