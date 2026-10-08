import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/axios'
import { useAuth } from '../../context/AuthContext'
import PortalIcon from '../../components/PortalIcon'

const roleLabel = (role) => ({ student: 'Student', advisor: 'Advisor', coordinator: 'Coordinator', administrator: 'Administrator' }[role] || role)

export default function ManageUsersPage() {
  const { user: signedInUser, logout } = useAuth()
  const navigate = useNavigate()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/users', { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data.users)) throw new Error('The users service returned an unexpected response. Restart the backend and retry.')
        setUsers(data.users); setError('')
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.response?.status === 404 ? 'The users service is not available. Restart the backend to load the latest changes, then retry.' : err.response?.data?.message || err.message || 'Could not load users.') })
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

  async function changeStatus(user) {
    setBusyId(user._id); setError(''); setNotice('')
    try {
      const { data } = await api.patch('/users/' + user._id + '/status', { isActive: !user.isActive })
      setUsers((previous) => previous.map((item) => item._id === data.user._id ? data.user : item))
      setNotice((user.fullName || user.email) + (data.user.isActive ? ' has been activated.' : ' has been deactivated.'))
      if (data.user._id === (signedInUser.id || signedInUser._id) && !data.user.isActive) {
        logout()
        navigate('/login', { replace: true, state: { message: 'Your account has been deactivated.' } })
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update account status.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="portal-page">
      <header className="portal-page-heading">
        <div><p className="portal-eyebrow">USER MANAGEMENT</p><h1>All users</h1><p>Manage access for students and staff. Deactivated accounts cannot log in.</p></div>
        <span className="portal-role-badge">{users.length} accounts</span>
      </header>
      <div className="users-toolbar">
        <label className="users-search"><PortalIcon name="search" /><input type="search" aria-label="Search users" placeholder="Search by name or GUC email" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <select aria-label="Filter users by role" value={role} onChange={(event) => setRole(event.target.value)}><option value="">All roles</option>{['student', 'advisor', 'coordinator', 'administrator'].map((value) => <option key={value} value={value}>{roleLabel(value)}</option>)}</select>
        <select aria-label="Filter users by status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Deactivated</option></select>
      </div>
      {error && <div className="portal-error" role="alert">{error}<button className="portal-button secondary" onClick={() => { setLoading(true); setReload((value) => value + 1) }} disabled={!!busyId || loading}>Retry</button></div>}
      {notice && <p className="users-success" role="status">{notice}</p>}
      {loading ? <div className="portal-card portal-state" role="status">Loading users…</div> : (
        <div className="portal-card users-table-wrap">
          <table className="users-table"><thead><tr><th>User</th><th>Role</th><th>Account status</th><th>Access</th></tr></thead>
            <tbody>{visible.map((user) => <tr key={user._id}>
              <td><strong>{user.fullName || 'Unnamed user'}</strong><small>{user.email}</small></td>
              <td><span className="users-role">{roleLabel(user.role)}</span></td>
              <td><span className={'users-status ' + (user.isActive ? 'active' : 'inactive')}><i />{user.isActive ? 'Active' : 'Deactivated'}</span></td>
              <td><button className={'portal-button ' + (user.isActive ? 'users-deactivate' : '')} disabled={!!busyId} aria-label={(user.isActive ? 'Deactivate ' : 'Activate ') + (user.fullName || user.email)} onClick={() => changeStatus(user)}>{busyId === user._id ? 'Updating…' : user.isActive ? 'Deactivate' : 'Activate'}</button></td>
            </tr>)}</tbody>
          </table>
          {visible.length === 0 && <div className="portal-state">No users match your search and filters.</div>}
        </div>
      )}
      {!loading && <p className="users-result-count">Showing {visible.length} of {users.length} users</p>}
    </div>
  )
}
