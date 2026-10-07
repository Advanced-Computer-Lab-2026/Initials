import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../api/axios'

const POLL_MS = 30000

const bellButtonStyle = {
  position: 'relative',
  padding: '8px 12px',
  color: 'var(--text)',
  backgroundColor: 'var(--bg-input)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  cursor: 'pointer',
}

const badgeStyle = {
  position: 'absolute',
  top: -6,
  right: -6,
  minWidth: 18,
  padding: '0 5px',
  fontSize: '0.75rem',
  fontWeight: 700,
  lineHeight: '18px',
  textAlign: 'center',
  color: 'var(--accent-text)',
  backgroundColor: 'var(--accent)',
  borderRadius: 9,
}

const panelStyle = {
  position: 'absolute',
  top: 'calc(100% + 8px)',
  right: 0,
  zIndex: 10,
  width: 320,
  maxWidth: 'calc(100vw - 32px)',
  maxHeight: 400,
  overflowY: 'auto',
  backgroundColor: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: 12,
  color: 'var(--text)',
}

const panelHeaderStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '10px 12px',
  borderBottom: '1px solid var(--border)',
}

const linkButtonStyle = {
  padding: 0,
  color: 'var(--accent)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  font: 'inherit',
}

const itemStyle = (isRead) => ({
  display: 'block',
  width: '100%',
  padding: '10px 12px',
  textAlign: 'left',
  color: 'var(--text)',
  backgroundColor: isRead ? 'transparent' : 'var(--bg-input)',
  border: 'none',
  borderBottom: '1px solid var(--border)',
  cursor: 'pointer',
  font: 'inherit',
})

const messageStyle = { padding: '16px 12px', color: 'var(--text-muted)' }

export default function NotificationBell() {
  const navigate = useNavigate()
  const wrapperRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const fetchCount = useCallback(async () => {
    try {
      const { data } = await api.get('/notifications/unread-count')
      setUnreadCount(data.count)
    } catch {
      // Keep the last known count; the next poll will try again.
    }
  }, [])

  const fetchList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/notifications')
      setNotifications(data.notifications)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load notifications.')
    } finally {
      setLoading(false)
    }
  }, [])

  // Poll the unread count every 30 seconds.
  useEffect(() => {
    fetchCount()
    const timer = setInterval(fetchCount, POLL_MS)
    return () => clearInterval(timer)
  }, [fetchCount])

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined

    function handleClick(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function toggleOpen() {
    const next = !open
    setOpen(next)
    if (next) {
      fetchList()
      fetchCount()
    }
  }

  async function markOneRead(notification) {
    if (!notification.isRead) {
      try {
        await api.patch(`/notifications/${notification._id}/read`)
        setNotifications((list) =>
          list.map((n) => (n._id === notification._id ? { ...n, isRead: true } : n))
        )
        setUnreadCount((count) => Math.max(0, count - 1))
      } catch (err) {
        setError(err.response?.data?.message || 'Could not mark as read.')
        return
      }
    }
    if (notification.link) {
      setOpen(false)
      navigate(notification.link)
    }
  }

  async function markAllRead() {
    try {
      await api.patch('/notifications/read-all')
      setNotifications((list) => list.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not mark all as read.')
    }
  }

  return (
    <div ref={wrapperRef} style={{ position: 'relative' }}>
      <button
        type="button"
        style={bellButtonStyle}
        onClick={toggleOpen}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
      >
        Notifications
        {unreadCount > 0 && (
          <span style={badgeStyle}>{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div style={panelStyle}>
          <div style={panelHeaderStyle}>
            <strong>Notifications</strong>
            <button
              type="button"
              style={{ ...linkButtonStyle, opacity: unreadCount ? 1 : 0.5 }}
              onClick={markAllRead}
              disabled={!unreadCount}
            >
              Mark all as read
            </button>
          </div>

          {error && (
            <p role="alert" style={{ ...messageStyle, color: 'var(--danger)', margin: 0 }}>
              {error}
            </p>
          )}

          {loading && <p style={{ ...messageStyle, margin: 0 }}>Loading…</p>}

          {!loading && !error && notifications.length === 0 && (
            <p style={{ ...messageStyle, margin: 0 }}>No notifications yet.</p>
          )}

          {!loading &&
            notifications.map((notification) => (
              <button
                key={notification._id}
                type="button"
                style={itemStyle(notification.isRead)}
                onClick={() => markOneRead(notification)}
              >
                <div style={{ fontWeight: notification.isRead ? 400 : 700 }}>
                  {notification.title}
                </div>
                {notification.message && (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                    {notification.message}
                  </div>
                )}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}
