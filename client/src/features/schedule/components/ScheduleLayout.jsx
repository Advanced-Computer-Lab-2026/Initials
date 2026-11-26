import { Outlet, useLocation } from 'react-router-dom'
import { ScheduleSessionProvider, useScheduleSession } from '../ScheduleSessionContext'
import { ErrorNotice } from './ui'

export function TermPicker() {
  const { terms, termId, setTermId, termsLoading, lookupError } = useScheduleSession()

  if (lookupError) {
    return <div className="mb-6 print:hidden"><ErrorNotice error={lookupError} onRetry={() => window.location.reload()} /></div>
  }

  return (
    <div className="academic-term-picker flex flex-col items-start gap-1 print:hidden">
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
    <ScheduleSessionProvider loadStudents={false}>
      <div className="page scheduling-workspace">
        {!/^\/student\/courses(?:\/|$)/.test(pathname) && !pathname.startsWith('/coordinator/groups') && !pathname.startsWith('/coordinator/tutorials') && !['/coordinator/assign', '/student/schedule', '/student/slot-change-requests', '/student/my-swap-requests', '/student/swap-requests', '/student/swap-request', '/student/swap-groups'].includes(pathname.replace(/\/$/, '')) && <div className="mb-4"><TermPicker /></div>}
        <Outlet />
      </div>
    </ScheduleSessionProvider>
  )
}
