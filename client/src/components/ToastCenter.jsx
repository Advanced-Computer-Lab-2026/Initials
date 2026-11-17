import { useEffect, useState } from 'react'
import { FEEDBACK_EVENT } from '../utils/feedback'
import Icon from './Icon'

const ICONS = { success: 'check', error: 'alert', info: 'info' }

export default function ToastCenter() {
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    const timers = new Map()
    const remove = (id) => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
      clearTimeout(timers.get(id))
      timers.delete(id)
    }
    const receive = (event) => {
      const toast = event.detail
      setToasts((current) => {
        const last = current.at(-1)
        const replacesLast = !toast.auto && last?.auto && last.type === toast.type && toast.at - last.at < 800
        return [...(replacesLast ? current.slice(0, -1) : current).slice(-2), toast]
      })
      timers.set(toast.id, setTimeout(() => remove(toast.id), toast.duration))
    }
    window.addEventListener(FEEDBACK_EVENT, receive)
    return () => {
      window.removeEventListener(FEEDBACK_EVENT, receive)
      timers.forEach(clearTimeout)
    }
  }, [])

  return (
    <aside className="toast-stack" aria-label="Messages" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast is-${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
          <Icon name={ICONS[toast.type] || ICONS.info} />
          <div><strong>{toast.title}</strong><p>{toast.message}</p></div>
          <button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setToasts((current) => current.filter((entry) => entry.id !== toast.id))}>
            <Icon name="close" />
          </button>
        </div>
      ))}
    </aside>
  )
}
