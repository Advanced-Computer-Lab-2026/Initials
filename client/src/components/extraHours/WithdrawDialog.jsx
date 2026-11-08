// Req 96: the submitting advisor confirms withdrawing a Pending extra-hours request.
import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { apiErrorMessage, disabledStyle, formatEGP, styles } from './extraHoursFormat'

export default function WithdrawDialog({ request, onCancel, onDone, onConflict }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)

  // Escape closes the dialog, but not while the withdrawal is being saved.
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !sending) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sending, onCancel])

  async function handleConfirm() {
    if (sending || conflict) return
    setSending(true)
    setError('')
    try {
      const { data } = await api.patch(`/extra-hours/${request.id}/withdraw`)
      onDone(data.request, data.message)
    } catch (err) {
      setError(apiErrorMessage(err, 'The request could not be withdrawn. Please try again.'))
      if (err.response?.status === 409) {
        setConflict(true)
        onConflict()
      }
      setSending(false)
    }
  }

  const who = request.student?.fullName || 'this student'

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        backgroundColor: 'color-mix(in srgb, var(--bg-page) 75%, transparent)',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="withdraw-dialog-title"
        style={{ ...styles.card, width: 'min(480px, 100%)', display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <h2 id="withdraw-dialog-title" style={{ margin: 0, fontSize: 20 }}>
          Withdraw this request?
        </h2>
        <p style={{ margin: 0 }}>
          The request for {who} ({request.totalHours} hours, {formatEGP(request.totalCost)}) will be withdrawn before the
          coordinator decides. This cannot be undone, but you can submit a new request afterwards.
        </p>

        {error && (
          <p role="alert" style={{ ...styles.errorText, margin: 0, fontWeight: 600 }}>
            {error}
          </p>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            style={{ ...styles.secondaryButton, ...(sending ? disabledStyle : {}) }}
            onClick={onCancel}
            disabled={sending}
          >
            {conflict ? 'Close' : 'Keep request'}
          </button>
          {!conflict && (
            <button
              type="button"
              style={{ ...styles.dangerButton, ...(sending ? disabledStyle : {}) }}
              onClick={handleConfirm}
              disabled={sending}
              autoFocus
            >
              {sending ? 'Withdrawing…' : 'Withdraw request'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
