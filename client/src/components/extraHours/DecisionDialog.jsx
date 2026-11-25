import { useEffect, useState } from 'react'
import { ReviewPanel } from '../staff-records/RecordControls'
import { PageHeader } from '../ui'
import api from '../../api/axios'
import { CostTable, EligibilitySummary } from './ExtraHoursUi'
import { MAX_NOTE_LENGTH, apiErrorMessage, formatEGP } from './extraHoursFormat'

const CONFLICT_MESSAGE = 'Already decided by another coordinator. The list has been reloaded.'

export default function DecisionDialog({ request, decision, onCancel, onDone, onConflict }) {
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(false)

  const approving = decision === 'Approved'
  const trimmedLength = note.trim().length
  const canConfirm = !sending && !conflict && trimmedLength > 0 && trimmedLength <= MAX_NOTE_LENGTH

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
    <>
      <PageHeader title={approving ? 'Approve extra hours' : 'Reject extra hours'} description={request.student?.fullName} />
      <div className="staff-review-grid">
        <ReviewPanel title="Itemized cost">
          <CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} />
        </ReviewPanel>
        <ReviewPanel title="Eligibility summary">
          <EligibilitySummary eligibility={request.eligibility} />
          {approving && (
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>
              When you confirm, the server re-checks eligibility with the student&apos;s current data.
            </p>
          )}
        </ReviewPanel>
      </div>
      <ReviewPanel title="Confirm your decision">
        <p className="section-note">{approving
          ? `The student can use the extra hours after paying ${formatEGP(request.totalCost)} or deferring the charge.`
          : 'The student will receive your reason for rejecting this request.'}</p>
        <label className="field">
          Note to the student (required)
          <textarea
            rows={3}
            value={note}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(e) => setNote(e.target.value)}
            disabled={sending || conflict}
            autoFocus
          />
          <span
            className="muted" style={{ alignSelf: 'flex-end', fontSize: 13, fontWeight: 400 }}
            aria-live="polite"
          >
            {note.length} / {MAX_NOTE_LENGTH}
          </span>
        </label>

        {error && (
          <div role="alert" className="text-danger" style={{ fontSize: 14 }}>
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

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={sending}
          >
            {conflict ? 'Close' : 'Cancel'}
          </button>
          {!conflict && (
            <button
              type="button"
              className={approving ? 'btn btn-primary' : 'btn btn-danger'}
              onClick={handleConfirm}
              disabled={!canConfirm}
            >
              {sending ? 'Saving…' : approving ? 'Confirm approval' : 'Confirm rejection'}
            </button>
          )}
        </div>
      </ReviewPanel>
    </>
  )
}
