import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { Badge, Notice } from './ui'

// Requirement 116: connect a Google calendar and copy the processed weekly schedule into it.
// Shown on the student's profile page.

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// What each result of the Google sign-in says.
const RETURN_MESSAGES = {
  connected: { tone: 'success', title: 'Google Calendar connected', text: 'Select “Sync now” to add your weekly schedule.' },
  denied: { tone: 'info', title: 'Calendar not connected', text: 'You did not allow access, so nothing was changed.' },
  invalid: { tone: 'error', title: 'The connection could not be confirmed', text: 'The sign-in link expired. Try connecting again.' },
  error: { tone: 'error', title: 'The connection failed', text: 'Google did not complete the connection. Try again.' },
}

export default function CalendarConnectCard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('') // 'connect' | 'sync' | 'disconnect' while a request runs
  // Google sends the student back to /profile?calendar=<result>: show that result once.
  const [message, setMessage] = useState(() => RETURN_MESSAGES[searchParams.get('calendar')] ?? null)

  const loadStatus = useCallback(() => api.get('/calendar/status')
    .then(({ data }) => { setStatus(data); setLoadError('') })
    .catch((err) => setLoadError(err.message)), [])

  useEffect(() => { loadStatus() }, [loadStatus])

  // Then clean the result out of the address bar, so a refresh does not show it again.
  useEffect(() => {
    if (!searchParams.has('calendar')) return
    const next = new URLSearchParams(searchParams)
    next.delete('calendar')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  // The shared toasts are switched off here (feedback: false): the result is shown inside the card instead.
  const run = async (name, action) => {
    setBusy(name)
    setMessage(null)
    try {
      await action()
    } catch (err) {
      setMessage({ tone: 'error', title: 'That didn’t work', text: err.message })
    } finally {
      setBusy('')
    }
  }

  const connect = () => run('connect', async () => {
    const { data } = await api.get('/calendar/auth-url')
    window.location.assign(data.url)
  })

  const sync = () => run('sync', async () => {
    const { data } = await api.post('/calendar/sync', null, { feedback: false })
    setMessage({
      tone: 'success',
      title: 'Calendar updated',
      text: `Added ${data.created} weekly ${data.created === 1 ? 'event' : 'events'} for ${data.term}.`,
    })
    await loadStatus()
  })

  const disconnect = () => run('disconnect', async () => {
    await api.delete('/calendar', { feedback: false })
    setMessage({ tone: 'info', title: 'Calendar disconnected', text: 'Events already added stay in your calendar. You can delete them there.' })
    await loadStatus()
  })

  const connected = Boolean(status?.connected)

  return (
    <section className="panel" aria-labelledby="calendar-card-title">
      <div className="panel-header">
        <div>
          <h2 id="calendar-card-title">Google Calendar</h2>
          <p>Add your weekly lectures, tutorials and labs to your own calendar.</p>
        </div>
        {status && <Badge tone={connected ? 'success' : 'neutral'}>{connected ? 'Connected' : 'Not connected'}</Badge>}
      </div>
      <div className="panel-body stack">
        {message && <Notice tone={message.tone} title={message.title}>{message.text}</Notice>}
        {loadError && (
          <Notice
            tone="error"
            title="Your calendar status could not be loaded"
            action={<button type="button" className="btn btn-secondary btn-sm" onClick={loadStatus}>Try again</button>}
          >
            {loadError}
          </Notice>
        )}

        {connected && (
          <p className="muted" style={{ margin: 0 }}>
            {status.lastSyncedAt ? `Last synced ${dateFormat.format(new Date(status.lastSyncedAt))}.` : 'Not synced yet.'}
          </p>
        )}

        {status && (
          <div className="row-actions">
            {connected ? (
              <>
                <button type="button" className="btn btn-primary" onClick={sync} disabled={Boolean(busy)}>
                  {busy === 'sync' ? 'Syncing…' : 'Sync now'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={disconnect} disabled={Boolean(busy)}>
                  {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={connect} disabled={Boolean(busy)}>
                {busy === 'connect' ? 'Opening Google…' : 'Connect Google Calendar'}
              </button>
            )}
          </div>
        )}

        <p className="field-hint">
          We never see your Google password. Only a processed schedule can be added, and syncing again replaces the events from the last sync.
        </p>
      </div>
    </section>
  )
}