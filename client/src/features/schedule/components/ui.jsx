import { Badge, EmptyState, ErrorNotice as SharedErrorNotice, Notice, PageHeader } from '../../../components/ui'

// Building blocks for the schedule screens. Most are the app-wide ones, re-exported
// so every schedule page imports from one place.
export { EmptyState, Notice, PageHeader }

export const inputClass = 'block'
export const buttonPrimary = 'btn btn-primary'
export const buttonSecondary = 'btn btn-secondary'
export const buttonQuiet = 'btn btn-ghost btn-sm'

export function Field({ label, htmlFor, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor} className="field-label">{label}</label>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  )
}

// With a retry button the error is about loading; without one it follows an action the user took.
export function ErrorNotice({ error, onRetry }) {
  return <SharedErrorNotice error={error} onRetry={onRetry} title={onRetry ? 'This could not be loaded' : 'That change was not saved'} />
}

export function LoadingBlock({ label = 'Loading' }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label={label}>
      <div className="skeleton h-7 w-1/3" />
      <div className="skeleton h-44" />
    </div>
  )
}

export function StatusPill({ published }) {
  return <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>
}

// Shown while no term can be selected yet.
export function NeedsTerm() {
  return (
    <EmptyState title="No academic term yet">
      Schedules are organised by term. Once an administrator creates one, choose it at the top of this page.
    </EmptyState>
  )
}
