import { useEffect, useRef, useState } from 'react'
import { fetchAcademic } from './academicApi'

// Mounted per student/year so switching records cancels an obsolete download.
export default function TranscriptDownload({ basePath, academicYear, request = fetchAcademic }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function download() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError(null)
    try {
      const blob = await request(`${basePath}/transcripts/${encodeURIComponent(academicYear)}/pdf`, {
        signal: controller.signal, responseType: 'blob',
      })
      if (controller.signal.aborted) return
      if (!(blob instanceof Blob) || !blob.type.includes('application/pdf')) throw new Error('The transcript PDF could not be downloaded.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `transcript-${academicYear}.pdf`
      document.body.appendChild(link)
      try { link.click() } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || 'The transcript PDF could not be downloaded.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="academic-transcript-download">
    <button type="button" disabled={busy} onClick={download}>{busy ? 'Preparing PDF…' : 'Download PDF'}</button>
    {busy && <p role="status">Preparing your transcript download.</p>}
    {error && <p role="alert" className="academic-error">{error}</p>}
  </div>
}
