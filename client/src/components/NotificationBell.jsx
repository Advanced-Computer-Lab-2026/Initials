import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import PortalIcon from './PortalIcon'

export default function NotificationBell({ fullPage = false }) {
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
  const notificationsPath = user.role === 'administrator' ? '/admin/notifications' : '/notifications'
  const fetchCount = useCallback(async () => {
    try { const { data } = await api.get('/notifications/unread-count'); setUnreadCount(data.count) }
    catch { /* Retry on the next poll. */ }
  }, [])
  const fetchList = useCallback(async () => {
    setLoading(true); setError('')
    try { const { data } = await api.get('/notifications'); setNotifications(data.notifications || []) }
    catch (err) { setError(err.response?.data?.message || 'Could not load notifications.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    Promise.resolve().then(fetchCount)
    const timer = setInterval(fetchCount, 30000)
    const refresh = () => { fetchCount(); if (fullPage || open) fetchList() }
    window.addEventListener('notifications-updated', refresh)
    return () => { clearInterval(timer); window.removeEventListener('notifications-updated', refresh) }
  }, [fetchCount, fetchList, fullPage, open])
  useEffect(() => { if (fullPage || open) Promise.resolve().then(fetchList) }, [fullPage, open, fetchList])
  useEffect(() => {
    if (!open || fullPage) return
    const click = (event) => { if (!wrapperRef.current?.contains(event.target)) setOpen(false) }
    const key = (event) => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    document.addEventListener('mousedown', click); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key) }
  }, [open, fullPage])

  async function markOneRead(notification) {
    if (busy) return
    setBusy(true); setError('')
    try {
      if (!notification.isRead) {
        await api.patch('/notifications/' + notification._id + '/read')
        setNotifications((list) => list.map((n) => n._id === notification._id ? { ...n, isRead: true } : n))
        setUnreadCount((count) => Math.max(0, count - 1))
        window.dispatchEvent(new Event('notifications-updated'))
      }
      if (notification.link && notification.link.startsWith('/') && !notification.link.startsWith('//')) { setOpen(false); navigate(notification.link) }
    } catch (err) { setError(err.response?.data?.message || 'Could not mark as read.') }
    finally { setBusy(false) }
  }
  async function markAllRead() {
    setBusy(true); setError('')
    try {
      await api.patch('/notifications/read-all')
      setNotifications((list) => list.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
      window.dispatchEvent(new Event('notifications-updated'))
    } catch (err) { setError(err.response?.data?.message || 'Could not mark all as read.') }
    finally { setBusy(false) }
  }
  const visible = notifications.filter((n) => filter === 'all' || !n.isRead)
  const panel = <div className={fullPage ? 'portal-card' : 'notification-dropdown'}>
    <div className="notification-toolbar"><div><h2>{fullPage ? 'Your inbox' : 'Notifications'}</h2><p>{unreadCount} unread {unreadCount === 1 ? 'notification' : 'notifications'}</p></div><button className="notification-read-all" disabled={!unreadCount || busy} onClick={markAllRead}>Mark all as read</button></div>
    {fullPage && <div className="notification-toolbar"><div className="notification-tabs" aria-label="Notification filters"><button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All updates</button><button aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread</button></div><button className="portal-button secondary" onClick={fetchList} disabled={loading || busy}>Refresh</button></div>}
    {error && <div className="portal-error" role="alert">{error}<button className="portal-button secondary" onClick={fetchList} disabled={busy}>Try again</button></div>}
    {loading && <p className="portal-state" role="status">Loading notifications…</p>}
    {!loading && !error && visible.length === 0 && <div className="portal-state"><strong>{filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}</strong><p>{filter === 'unread' ? 'There are no unread updates.' : 'New university updates will appear here.'}</p></div>}
    {!loading && !error && <ul className="notification-list">{visible.map((notification) => <li key={notification._id}><button className={'notification-item' + (!notification.isRead ? ' unread' : '')} disabled={busy} onClick={() => markOneRead(notification)}><span className="notification-item-icon"><PortalIcon name="notifications" /></span><span className="notification-item-content"><strong>{notification.title}</strong>{notification.message && <p>{notification.message}</p>}{notification.createdAt && <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time>}</span>{!notification.isRead && <span className="notification-dot" aria-label="Unread" />}</button></li>)}</ul>}
    {!fullPage && <Link to={notificationsPath} className="notification-footer" onClick={() => setOpen(false)}>View all notifications</Link>}
  </div>
  if (fullPage) return panel
  return <div className="notification-wrapper" ref={wrapperRef}><button className="notification-trigger" ref={triggerRef} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={'Notifications' + (unreadCount ? ', ' + unreadCount + ' unread' : '')}><PortalIcon name="notifications" /><span>Notifications</span>{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>{open && panel}</div>
}
