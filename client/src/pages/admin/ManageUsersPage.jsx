import { useEffect, useMemo, useState } from 'react'
import api from '../../api/axios'
import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { AccountStatus, EmptyState, ErrorNotice, Loading, PageHeader, ROLE_LABELS } from '../../components/ui'

export default function ManageUsersPage() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/users', { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data.users)) throw new Error('The server sent an unexpected response. Restart the backend, then try again.')
        setUsers(data.users); setError('')
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setError(err.response?.status === 404
          ? 'The user accounts service isn’t running. Restart the backend, then try again.'
          : err.response?.data?.message || err.message || 'Check your connection and try again.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return users.filter((user) =>
      (!term || [user.fullName, user.email].some((value) => value?.toLowerCase().includes(term))) &&
      (!role || user.role === role) &&
      (!status || user.isActive === (status === 'active'))
    )
  }, [users, query, role, status])

  // The result is confirmed by the toast the API layer raises, so nothing extra is shown here.
  async function changeStatus(user) {
    setBusyId(user._id)
    try {
      const { data } = await api.patch('/users/' + user._id + '/status', { isActive: !user.isActive })
      setUsers((previous) => previous.map((item) => item._id === data.user._id ? data.user : item))
    } catch {
      // The failure toast already explains what went wrong.
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="page">
      <PageHeader title="User accounts" description="Deactivating an account blocks sign-in but keeps all of its history. You can reactivate it at any time." />

      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input type="search" aria-label="Search users" placeholder="Search by name or email" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select aria-label="Role" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">All roles</option>
          {['student', 'ta', 'dr', 'coordinator'].map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
        </select>
        <select aria-label="Account status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </select>
      </div>

      {loading ? <Loading label="Loading user accounts…" />
        : error ? <ErrorNotice error={error} title="User accounts could not be loaded" onRetry={() => { setLoading(true); setReload((value) => value + 1) }} />
        : visible.length === 0 ? (
          <EmptyState title={users.length === 0 ? 'No user accounts yet' : 'No accounts match'}>
            {users.length === 0 ? 'Accounts appear here once they are added to the database.' : 'Try a different search, role or status.'}
          </EmptyState>
        ) : (
          <DataTable>
            <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Account</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{visible.map((user) => {
              const name = user.fullName || user.email
              return (
                <tr key={user._id}>
                  <td><span className="cell-title">{user.fullName || 'Unnamed user'}</span><span className="cell-sub">{user.email}</span></td>
                  <td>{ROLE_LABELS[user.role] || user.role}</td>
                  <td><AccountStatus active={user.isActive} /></td>
                  <td className="num">
                    <button type="button" className={'btn btn-sm ' + (user.isActive ? 'btn-danger' : 'btn-secondary')} disabled={!!busyId} aria-label={(user.isActive ? 'Deactivate ' : 'Activate ') + name} onClick={() => changeStatus(user)}>
                      {busyId === user._id ? 'Saving…' : user.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              )
            })}</tbody>
          </DataTable>
        )}
      {!loading && !error && <p className="count-note">Showing {visible.length} of {users.length} accounts</p>}
    </div>
  )
}
