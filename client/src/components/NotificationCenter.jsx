import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import Icon from './Icon'
import PaginatedList from './PaginatedList'
import { EmptyState, ErrorNotice, Loading } from './ui'
import './NotificationCenter.css'

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const CATEGORIES = {
  schedule: { label: 'Scheduling', icon: 'calendar' },
  finance: { label: 'Payments', icon: 'wallet' },
  academic: { label: 'Academic', icon: 'book' },
  general: { label: 'Updates', icon: 'bell' },
}
function categoryOf(notification) {
  const type = (notification.type || '').toUpperCase()
  if (/PAYMENT|REFUND|DEFER|WALLET|SETTLE|CHARGE/.test(type)) return 'finance'
  if (/SWAP|SCHEDULE|SLOT|REVIEW|PROCESS|REOPEN/.test(type)) return 'schedule'
  if (/JTA|COURSE|GRADUAT|EXIT|EXAM|EXTRA_HOUR|PROBATION|ADVISOR/.test(type)) return 'academic'
  return 'general'
}
function formattedTime(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? timeFormat.format(date) : ''
}

export default function NotificationCenter({ fullPage = false }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const panelId = useId()
  const wrapperRef = useRef(null)
  const triggerRef = useRef(null)
  const countPending = useRef(false)
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(fullPage)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [filter, setFilter] = useState('all')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const inboxPath = user.role === 'administrator' ? '/admin/notifications' : '/notifications'

  const fetchCount = useCallback(async () => {
    if (document.hidden || countPending.current) return
    countPending.current = true
    try { const { data } = await api.get('/notifications/unread-count'); setUnreadCount(data.count || 0) }
    catch { /* Keep the last count until the next refresh. */ }
    finally { countPending.current = false }
  }, [])
  const fetchList = useCallback(async () => {
    setLoading(true)
    setError('')
    try { const { data } = await api.get('/notifications'); setNotifications(data.notifications || []) }
    catch (err) { setError(err.response?.data?.message || 'Your notifications could not be loaded.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchCount)
    const refresh = () => { if (!document.hidden) { fetchCount(); if (fullPage || open) fetchList() } }
    const timer = setInterval(refresh, 30000)
    const onVisible = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('notifications-updated', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('notifications-updated', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [fetchCount, fetchList, fullPage, open])
  useEffect(() => { if (fullPage || open) Promise.resolve().then(fetchList) }, [fullPage, open, fetchList])
  useEffect(() => {
    if (!open || fullPage) return undefined
    const onClick = event => { if (!wrapperRef.current?.contains(event.target)) setOpen(false) }
    const onKey = event => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open, fullPage])

  async function read(notification, followLink = true) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setFeedback('')
    try {
      if (!notification.isRead) {
        await api.patch('/notifications/' + notification._id + '/read', undefined, { feedback: false })
        setNotifications(list => list.map(item => item._id === notification._id ? { ...item, isRead: true } : item))
        setUnreadCount(count => Math.max(0, count - 1))
        if (!followLink || !notification.link) setFeedback('Notification marked as read.')
        window.dispatchEvent(new Event('notifications-updated'))
      }
      if (followLink && notification.link?.startsWith('/') && !notification.link.startsWith('//')) {
        setOpen(false)
        navigate(notification.link)
      }
    } catch (err) { setActionError(err.response?.data?.message || 'Could not mark this notification as read. Try again.') }
    finally { setBusy(false) }
  }
  async function markAllRead() {
    if (busy) return
    setBusy(true)
    setActionError('')
    setFeedback('')
    try {
      await api.patch('/notifications/read-all', undefined, { feedback: false })
      setNotifications(list => list.map(item => ({ ...item, isRead: true })))
      setUnreadCount(0)
      setFeedback('All notifications marked as read.')
      window.dispatchEvent(new Event('notifications-updated'))
    } catch (err) { setActionError(err.response?.data?.message || 'Could not mark your notifications as read. Try again.') }
    finally { setBusy(false) }
  }

  async function decidePlanHours(notification, decision) {
    if (busy) return
    setBusy(true); setActionError(''); setFeedback('')
    try {
      const { data } = await api.patch(`/notifications/${notification._id}/plan-hours`, { decision }, { feedback: false })
      setFeedback(data.message)
      await fetchList()
      window.dispatchEvent(new Event('notifications-updated'))
    } catch (err) {
      setActionError(err.response?.data?.message || 'Could not save the decision. Try again.')
      if (err.response?.status === 409) await fetchList()
    } finally { setBusy(false) }
  }

  const visible = notifications.filter(item => (filter === 'all' || !item.isRead)
    && (category === 'all' || categoryOf(item) === category)
    && `${item.title || ''} ${item.message || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
  const availableCategories = Object.entries(CATEGORIES).filter(([key]) => notifications.some(item => categoryOf(item) === key))

  function renderNotification(notification) {
    const kind = categoryOf(notification)
    const meta = CATEGORIES[kind]
    const time = formattedTime(notification.createdAt)
    const linked = notification.link?.startsWith('/') && !notification.link.startsWith('//')
    const bookingAction = linked && notification.link.startsWith('/student/projects?') && notification.link.endsWith('&view=evaluation')
      && /booking is open|book your project evaluation/i.test(notification.title)
    return <article key={notification._id} className={`inbox-item${notification.isRead ? '' : ' is-unread'}`} role="listitem">
      <button type="button" className="inbox-item-main" disabled={busy} onClick={() => read(notification)} aria-label={`${notification.isRead ? '' : 'Unread: '}${notification.title}${bookingAction ? '. Book now' : linked ? '. Open details' : ''}`}>
        <span className={`inbox-category-icon inbox-category-${kind}`}><Icon name={meta.icon} /></span>
        <span className="inbox-item-content">
          <span className="inbox-item-meta"><span>{meta.label}</span>{time && <time dateTime={notification.createdAt}>{time}</time>}</span>
          <strong>{notification.title}{!notification.isRead && <span className="inbox-unread-dot" aria-label="Unread" />}</strong>
          {notification.message && <span className="inbox-item-message">{notification.message}</span>}
          {bookingAction && <span className="inbox-item-message"><strong>Book Now</strong></span>}
        </span>
        {linked && <span className="inbox-item-chevron"><Icon name="chevron-right" /></span>}
      </button>
      {!notification.isRead && <button type="button" className="inbox-read-button" disabled={busy} onClick={() => read(notification, false)} aria-label={`Mark as read: ${notification.title}`} title="Mark as read"><Icon name="check" /></button>}
      {user.role === 'coordinator' && notification.planHours?.plan && <div className="inbox-plan-actions">
        {notification.planHours.status === 'Pending' ? <>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => decidePlanHours(notification, 'Approved')}>Approve extra hours</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => decidePlanHours(notification, 'Rejected')}>Reject</button>
        </> : <span className="inbox-plan-decision">{['Approved', 'Rejected'].includes(notification.planHours.status) ? `Extra hours ${notification.planHours.status.toLowerCase()}` : 'Plan changed. The advisor must send an updated notification.'}</span>}
      </div>}
    </article>
  }

  const panel = <section id={panelId} className={fullPage ? 'notification-inbox' : 'notify-popover notification-inbox notification-inbox--popover'} aria-label="Notification inbox" {...(!fullPage ? { role: 'dialog' } : {})}>
    <header className="inbox-heading">
      <span className="inbox-heading-icon"><Icon name="bell" /></span>
      <div><h2>{fullPage ? 'Your inbox' : 'Notifications'}</h2><p>{unreadCount ? `${unreadCount} unread ${unreadCount === 1 ? 'update' : 'updates'}` : 'You’re all caught up'}</p></div>
      {unreadCount > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={busy || loading} onClick={markAllRead}><Icon name="check" />Mark all read</button>}
      {!fullPage && <button type="button" className="inbox-close" aria-label="Close notifications" onClick={() => { setOpen(false); triggerRef.current?.focus() }}><Icon name="close" /></button>}
    </header>
    <div className="inbox-controls">
      <div className="inbox-read-filters" role="group" aria-label="Filter notifications">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All updates<span>{notifications.length}</span></button>
        <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread<span>{unreadCount}</span></button>
      </div>
      {fullPage && <label className="inbox-search"><Icon name="search" /><span className="sr-only">Search notifications</span><input type="search" placeholder="Search your notifications" value={search} onChange={event => setSearch(event.target.value)} /></label>}
    </div>
    {fullPage && availableCategories.length > 1 && <div className="inbox-categories" role="group" aria-label="Notification category">
      <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All categories</button>
      {availableCategories.map(([key, meta]) => <button type="button" key={key} aria-pressed={category === key} onClick={() => setCategory(key)}><Icon name={meta.icon} />{meta.label}</button>)}
    </div>}
    {actionError && <div className="inbox-feedback"><ErrorNotice error={actionError} title="Action could not be completed" /></div>}
    {feedback && <p className="inbox-success" role="status"><Icon name="check" />{feedback}</p>}
    {error && <div className="inbox-feedback"><ErrorNotice error={error} title="Notifications unavailable" onRetry={fetchList} /></div>}
    {loading && notifications.length === 0 && <Loading label="Loading notifications…" />}
    {!loading && !error && !visible.length && <div className="inbox-empty"><span className="inbox-heading-icon"><Icon name={search ? 'search' : 'check'} /></span>
      <EmptyState boxed={false} title={search || category !== 'all' ? 'No matching notifications' : filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}>{search || category !== 'all' ? 'Try another search or category.' : 'Your schedule, requests and payment updates appear here.'}</EmptyState>
      {(search || category !== 'all' || filter === 'unread') && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setFilter('all'); setCategory('all'); setSearch('') }}>Show all updates</button>}
    </div>}
    {!error && visible.length > 0 && (fullPage
      ? <PaginatedList className="inbox-list" role="list" noun="notifications" defaultPageSize={10}>{visible.map(renderNotification)}</PaginatedList>
      : <div className="inbox-list" role="list">{visible.slice(0, 5).map(renderNotification)}</div>)}
    {!fullPage && <Link to={inboxPath} className="inbox-footer" onClick={() => setOpen(false)}>View all notifications<Icon name="chevron-right" /></Link>}
  </section>
  if (fullPage) return panel
  return <div className="notify" ref={wrapperRef}>
    <button type="button" className="icon-button" ref={triggerRef} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-controls={open ? panelId : undefined} aria-expanded={open} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} title="Notifications">
      <Icon name="bell" />{unreadCount > 0 && <span className="notify-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {open && panel}
  </div>
}
