// Req 90: the advising student confirms Pay now or Add to next installment. Only the choice is
// saved; the request stays Awaiting Payment Choice until the payment (req 91) or the deferral
// (req 92) is completed.
import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { apiErrorMessage, disabledStyle, formatEGP, styles } from './extraHoursFormat'

const COPY = {
  PayNow: {
    title: 'Pay now?',
    confirm: 'Confirm: pay now',
    explain: (amount) =>
      `Your choice will be saved and you will continue to payment for ${amount}. ` +
      'Your extra hours become active only after the payment succeeds.',
  },
  Defer: {
    title: 'Add to your next installment?',
    confirm: 'Confirm: add to next installment',
    explain: (amount) =>
      `${amount} will be added to your next university installment once the deferral is confirmed, ` +
      'and your extra hours become active at that point. Nothing is charged to your wallet or card.',
  },
}

export default function SettlementDialog({ request, option, onCancel, onDone, onConflict }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const copy = COPY[option]
  const amount = formatEGP(request.totalCost)

  // Escape closes the dialog, but not while the choice is being saved.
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
      const { data } = await api.post(`/extra-hours/mine/${request.id}/settlement`, { option, confirm: true })
      onDone(data)
    } catch (err) {
      setError(apiErrorMessage(err, 'Your choice could not be saved. Please try again.'))
      if (err.response?.status === 409) {
        setConflict(true)
        onConflict()
      }
      setSending(false)
    }
  }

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
        aria-labelledby="settlement-dialog-title"
        style={{ ...styles.card, width: 'min(480px, 100%)', display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <h2 id="settlement-dialog-title" style={{ margin: 0, fontSize: 20 }}>
          {copy.title}
        </h2>
        <div>
          <span style={{ ...styles.muted, fontSize: 14 }}>Total amount</span>
          <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{amount}</div>
        </div>
        <p style={{ margin: 0 }}>{copy.explain(amount)}</p>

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
            {conflict ? 'Close' : 'Cancel'}
          </button>
          {!conflict && (
            <button
              type="button"
              style={{ ...styles.primaryButton, ...(sending ? disabledStyle : {}) }}
              onClick={handleConfirm}
              disabled={sending}
              autoFocus
            >
              {sending ? 'Saving…' : copy.confirm}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
