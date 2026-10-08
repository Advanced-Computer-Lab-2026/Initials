import { Outlet } from 'react-router-dom'
import { ScheduleSessionProvider, useScheduleSession } from '../ScheduleSessionContext'
import { ErrorNotice, inputClass } from './ui'

// The term every schedule screen works in. Navigation lives in the portal sidebar.
function TermBar() {
  const { terms, termId, setTermId, termsLoading, lookupError } = useScheduleSession();

  if (lookupError) {
    return (
      <div className="mb-6 print:hidden">
        <ErrorNotice error={lookupError} />
      </div>
    );
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
      <label htmlFor="schedule-term" className="text-sm font-medium text-ink">
        Academic term
      </label>
      <select
        id="schedule-term"
        className={`${inputClass} max-w-xs`}
        value={termId}
        onChange={(event) => setTermId(event.target.value)}
        disabled={termsLoading || terms.length === 0}
      >
        {termsLoading && <option value="">Loading terms…</option>}
        {!termsLoading && terms.length === 0 && <option value="">No terms yet</option>}
        {terms.map((term) => (
          <option key={term.id} value={term.id}>
            {term.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function ScheduleLayout() {
  return (
    <ScheduleSessionProvider>
      <div className="portal-page">
        <TermBar />
        <Outlet />
      </div>
    </ScheduleSessionProvider>
  );
}
