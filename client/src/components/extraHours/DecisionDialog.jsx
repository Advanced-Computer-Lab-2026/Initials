// Req 87: the coordinator confirms Approve or Reject with a required response note.
import { useEffect, useState } from 'react'
import api from '../../api/axios'
import { CostTable, EligibilitySummary } from './ExtraHoursUi'
import { MAX_NOTE_LENGTH, apiErrorMessage, disabledStyle, formatEGP, styles } from './extraHoursFormat'

const CONFLICT_MESSAGE = 'Already decided by another coordinator. The list has been reloaded.'

export default function DecisionDialog({ request, decision, onCancel, onDone, onConflict }) {
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null) // { message, reasons }
  const [conflict, setConflict] = useState(false)

  const approving = decision === 'Approved'
  const trimmedLength = note.trim().length
  const canConfirm = !sending && !conflict && trimmedLength > 0 && trimmedLength <= MAX_NOTE_LENGTH

  // Escape closes the dialog, but not while the decision is being saved.
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !sending) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sending, onCancel])

  async function handleConfirm() {
    if (!canConfirm) return
    setSending(true)
    setError(null)
    try {
      const { data } = await api.patch(`/extra-hours/${request.id}/decision`, { decision, note: note.trim() })
      onDone(data.request, data.message)
    } catch (err) {
      const status = err.response?.status
      if (status === 409) {
        setConflict(true)
        setError({ message: CONFLICT_MESSAGE })
        onConflict()
      } else {
        setError({
          message: apiErrorMessage(err, 'The decision could not be saved. Please try again.'),
          reasons: err.response?.data?.reasons ?? [],
        })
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
        aria-labelledby="decision-dialog-title"
        style={{
          ...styles.card,
          width: 'min(620px, 100%)',
          maxHeight: 'calc(100vh - 32px)',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div>
          <h2 id="decision-dialog-title" style={{ margin: '0 0 6px', fontSize: 20 }}>
            {approving ? 'Approve this request?' : 'Reject this request?'}
          </h2>
          <p style={{ ...styles.muted, margin: 0 }}>
            {approving
              ? `Approval confirms the eligibility rules and the cost of ${formatEGP(request.totalCost)}. ` +
                'The student can then choose how to pay. The extra hours are not activated until they pay or defer.'
              : 'The student will be told the request was rejected, together with your note.'}
          </p>
        </div>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Itemized cost</h3>
          <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />
        </section>

        <section>
          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Eligibility summary</h3>
          <EligibilitySummary eligibility={request.eligibility} />
          {approving && (
            <p style={{ ...styles.muted, margin: '8px 0 0', fontSize: 14 }}>
              When you confirm, the server re-checks eligibility with the student&apos;s current data.
            </p>
          )}
        </section>

        <label style={styles.label}>
          Response note (required)
          <textarea
            style={{ ...styles.input, minHeight: 96, resize: 'vertical' }}
            value={note}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(e) => setNote(e.target.value)}
            disabled={sending || conflict}
            autoFocus
          />
          <span
            style={{ alignSelf: 'flex-end', fontSize: 13, fontWeight: 400, ...styles.muted }}
            aria-live="polite"
          >
            {note.length} / {MAX_NOTE_LENGTH}
          </span>
        </label>

        {error && (
          <div role="alert" style={{ ...styles.errorText, fontSize: 14 }}>
            <strong>{error.message}</strong>
            {error.reasons?.length > 0 && (
              <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {error.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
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
              style={{
                ...(approving ? styles.primaryButton : styles.dangerButton),
                ...(canConfirm ? {} : disabledStyle),
              }}
              onClick={handleConfirm}
              disabled={!canConfirm}
            >
              {sending ? 'Saving…' : approving ? 'Confirm approval' : 'Confirm rejection'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
