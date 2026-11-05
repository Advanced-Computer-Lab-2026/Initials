import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import Icon from './Icon'
import { EmptyState, ErrorNotice, Loading } from './ui'

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// The bell in the top bar, and with `fullPage` the whole inbox on the Notifications page.
export default function NotificationCenter({ fullPage = false }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const wrapperRef = useRef(null)
  const triggerRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(fullPage)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState(false)
  const inboxPath = user.role === 'administrator' ? '/admin/notifications' : '/notifications'

  const fetchCount = useCallback(async () => {
    try { const { data } = await api.get('/notifications/unread-count'); setUnreadCount(data.count) }
    catch { /* The next poll tries again. */ }
  }, [])

  const fetchList = useCallback(async () => {
    setLoading(true); setError('')
    try { const { data } = await api.get('/notifications'); setNotifications(data.notifications || []) }
    catch (err) { setError(err.response?.data?.message || 'Your notifications could not be loaded.') }
    finally { setLoading(false) }
  }, [])

  // Poll the unread count, and refresh when another copy of this component marks something read.
  useEffect(() => {
    Promise.resolve().then(fetchCount)
    const timer = setInterval(fetchCount, 30000)
    const refresh = () => { fetchCount(); if (fullPage || open) fetchList() }
    window.addEventListener('notifications-updated', refresh)
    return () => { clearInterval(timer); window.removeEventListener('notifications-updated', refresh) }
  }, [fetchCount, fetchList, fullPage, open])

  useEffect(() => { if (fullPage || open) Promise.resolve().then(fetchList) }, [fullPage, open, fetchList])

  // The dropdown closes on an outside click or Escape.
  useEffect(() => {
    if (!open || fullPage) return undefined
    const onClick = (event) => { if (!wrapperRef.current?.contains(event.target)) setOpen(false) }
    const onKey = (event) => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    document.addEventListener('mousedown', onClick); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open, fullPage])

  // Marks a notification read, then follows its link when it has one inside the app.
  async function openNotification(notification) {
    if (busy) return
    setBusy(true); setError('')
    try {
      if (!notification.isRead) {
        await api.patch('/notifications/' + notification._id + '/read', undefined, { feedback: false })
        setNotifications((list) => list.map((item) => item._id === notification._id ? { ...item, isRead: true } : item))
        setUnreadCount((count) => Math.max(0, count - 1))
        window.dispatchEvent(new Event('notifications-updated'))
      }
      if (notification.link && notification.link.startsWith('/') && !notification.link.startsWith('//')) { setOpen(false); navigate(notification.link) }
    } catch (err) { setError(err.response?.data?.message || 'That notification could not be marked as read.') }
    finally { setBusy(false) }
  }

  async function markAllRead() {
    setBusy(true); setError('')
    try {
      await api.patch('/notifications/read-all', undefined, { feedback: false })
      setNotifications((list) => list.map((item) => ({ ...item, isRead: true })))
      setUnreadCount(0)
      window.dispatchEvent(new Event('notifications-updated'))
    } catch (err) { setError(err.response?.data?.message || 'Your notifications could not be marked as read.') }
    finally { setBusy(false) }
  }

  const visible = notifications.filter((item) => filter === 'all' || !item.isRead)

  const panel = (
    <div className={fullPage ? 'panel' : 'notify-popover'}>
      <div className="panel-header">
        <div>
          <h2>{fullPage ? 'Inbox' : 'Notifications'}</h2>
          <p>{unreadCount === 0 ? 'Nothing unread' : `${unreadCount} unread`}</p>
        </div>
        <div className="row-actions">
          {fullPage && (
            <div className="segmented" role="group" aria-label="Show">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
              <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread</button>
            </div>
          )}
          <button type="button" className="btn btn-ghost btn-sm" disabled={!unreadCount || busy} onClick={markAllRead}>Mark all as read</button>
        </div>
      </div>

      {error && <div className="panel-body"><ErrorNotice error={error} title="Notifications unavailable" onRetry={fetchList} /></div>}
      {loading && notifications.length === 0 && <Loading label="Loading notifications…" />}
      {!loading && !error && visible.length === 0 && (
        <EmptyState boxed={false} title={filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}>
          {filter === 'unread' ? 'Everything here has been read.' : 'Updates about your schedule and requests will appear here.'}
        </EmptyState>
      )}
      {!error && visible.length > 0 && (
        <ul className="notify-list">
          {visible.map((notification) => (
            <li key={notification._id}>
              <button type="button" className={'notify-item' + (notification.isRead ? '' : ' is-unread')} disabled={busy} onClick={() => openNotification(notification)}>
                <span className="notify-dot" aria-hidden="true" />
                <span>
                  <strong>{notification.title}{!notification.isRead && <span className="sr-only"> (unread)</span>}</strong>
                  {notification.message && <p>{notification.message}</p>}
                  {notification.createdAt && <time dateTime={notification.createdAt}>{timeFormat.format(new Date(notification.createdAt))}</time>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!fullPage && <Link to={inboxPath} className="notify-footer" onClick={() => setOpen(false)}>Open inbox</Link>}
    </div>
  )

  if (fullPage) return panel

  return (
    <div className="notify" ref={wrapperRef}>
      <button type="button" className="icon-button" ref={triggerRef} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={'Notifications' + (unreadCount ? `, ${unreadCount} unread` : '')} title="Notifications">
        <Icon name="bell" />
        {unreadCount > 0 && <span className="notify-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && panel}
    </div>
  )
}
