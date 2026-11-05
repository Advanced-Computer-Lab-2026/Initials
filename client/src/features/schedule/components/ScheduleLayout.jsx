import { Outlet, useLocation } from 'react-router-dom'
import { ScheduleSessionProvider, useScheduleSession } from '../ScheduleSessionContext'
import { ErrorNotice } from './ui'

// The term every schedule screen works in. Navigation lives in the sidebar.
function TermPicker() {
  const { terms, termId, setTermId, termsLoading, lookupError } = useScheduleSession()

  if (lookupError) {
    return <div className="mb-6 print:hidden"><ErrorNotice error={lookupError} onRetry={() => window.location.reload()} /></div>
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
      <label htmlFor="schedule-term" className="field-label">Academic term</label>
      <select
        id="schedule-term"
        className="w-auto min-w-52"
        value={termId}
        onChange={(event) => setTermId(event.target.value)}
        disabled={termsLoading || terms.length === 0}
      >
        {termsLoading && <option value="">Loading terms…</option>}
        {!termsLoading && terms.length === 0 && <option value="">No terms yet</option>}
        {terms.map((term) => <option key={term.id} value={term.id}>{term.name}{term.isCurrent ? ' (current)' : ''}</option>)}
      </select>
    </div>
  )
}

export default function ScheduleLayout() {
  const { pathname } = useLocation()
  return (
    <ScheduleSessionProvider>
      <div className="page">
        {/* Assign students always works in the current term, so it has no term to pick. */}
        {pathname !== '/coordinator/assign' && <TermPicker />}
        <Outlet />
      </div>
    </ScheduleSessionProvider>
  )
}
