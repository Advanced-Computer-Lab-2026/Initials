import { useState } from 'react'
import Icon from '../../components/Icon'
import { downloadTranscriptPdf } from './downloadTranscriptPdf'

// Builds the PDF in the browser, the same way the weekly schedule download does.
export default function TranscriptDownload({ transcript }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function download() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await downloadTranscriptPdf(transcript)
    } catch (failure) {
      console.error(failure)
      setError('The PDF could not be created. Try again, or print this page instead.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={download}>
        <Icon name="download" />{busy ? 'Preparing PDF…' : 'Download PDF'}
      </button>
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  )
}
