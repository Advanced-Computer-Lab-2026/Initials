import { useEffect, useId, useRef, useState } from 'react'
import { ReviewPanel } from '../staff-records/RecordControls'
import { Notice, PageHeader } from '../ui'
import api from '../../api/axios'
import { CostTable, EligibilitySummary } from './ExtraHoursUi'
import { MAX_NOTE_LENGTH, apiErrorMessage, formatEGP } from './extraHoursFormat'

const CONFLICT_MESSAGE = 'Already decided by another coordinator. The list has been reloaded.'

export default function DecisionDialog({ request, decision, onCancel, onDone, onConflict, embedded = false }) {
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(false)
  const noteId = useId()
  const feedback = useRef(null)

  const approving = decision === 'Approved'
  const trimmedLength = note.trim().length
  const canConfirm = !sending && !conflict && trimmedLength > 0 && trimmedLength <= MAX_NOTE_LENGTH

  useEffect(() => {
    if (!error) return
    feedback.current?.focus({ preventScroll: true })
    feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [error])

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
      const { data } = await api.patch(`/extra-hours/${request.id}/decision`, { decision, note: note.trim() }, { feedback: false })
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

  const form = <form className="eh-decision-form" aria-busy={sending} onSubmit={event => { event.preventDefault(); handleConfirm() }}>
        <p className="eh-decision-context">{approving
          ? `${formatEGP(request.totalCost)} — payment or confirmed deferral is required before using the hours.`
          : 'Your response will be sent to the student.'}</p>
        <label className="field" htmlFor={noteId}>
          <span className="eh-note-heading">{approving ? 'Approval note' : 'Reason for rejection'} <span>(required)</span></span>
          <textarea
            id={noteId}
            aria-describedby={`${noteId}-count`}
            rows={3}
            value={note}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(e) => setNote(e.target.value)}
            disabled={sending || conflict}
            autoFocus
            placeholder={approving ? 'Explain your approval' : 'Explain why this request is rejected'}
          />
          <span
            id={`${noteId}-count`}
            className="eh-note-count"
          >
            {note.length} / {MAX_NOTE_LENGTH}
          </span>
        </label>

        {error && (
          <div ref={feedback} tabIndex={-1} className="eh-decision-feedback">
            <Notice tone="error" title="Decision could not be saved">
            <p>{error.message}</p>
            {error.reasons?.length > 0 && (
              <ul>
                {error.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
            </Notice>
          </div>
        )}

        <div className="eh-decision-actions">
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
      </form>

  if (embedded) return form
  return (
    <>
      <PageHeader title={approving ? 'Approve extra hours' : 'Reject extra hours'} description={request.student?.fullName} />
      <div className="staff-review-grid">
        <ReviewPanel title="Itemized cost"><CostTable courses={request.courses} totalHours={request.totalHours} totalCost={request.totalCost} /></ReviewPanel>
        <ReviewPanel title="Eligibility summary"><EligibilitySummary eligibility={request.eligibility} /></ReviewPanel>
      </div>
      <ReviewPanel title="Confirm your decision">{form}</ReviewPanel>
    </>
  )
}
