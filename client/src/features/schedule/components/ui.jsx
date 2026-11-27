import { Badge, EmptyState, ErrorNotice as SharedErrorNotice, Loading, Notice, PageHeader } from '../../../components/ui'

export { EmptyState, Notice, PageHeader }

export const inputClass = 'block'
export const buttonPrimary = 'btn btn-primary'
export const buttonSecondary = 'btn btn-secondary'
export const buttonQuiet = 'btn btn-ghost btn-sm'

export function Field({ label, htmlFor, hint, children, className = '' }) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={htmlFor} className="field-label">{label}</label>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  )
}

export function ErrorNotice({ error, onRetry }) {
  return <SharedErrorNotice error={error} onRetry={onRetry} title={onRetry ? 'This could not be loaded' : 'That change was not saved'} />
}

export function LoadingBlock({ label = 'Loading' }) {
  return <Loading label={label} />
}

export function StatusPill({ published }) {
  return <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>
}

export function NeedsTerm() {
  return (
    <EmptyState title="No academic term yet">
      Schedules are organised by term. Once an administrator creates one, choose it at the top of this page.
    </EmptyState>
  )
}
