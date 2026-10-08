// Shared building blocks for the schedule screens.

export const inputClass =
  'block w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink shadow-xs ' +
  'disabled:cursor-not-allowed disabled:bg-paper disabled:text-muted';

export const buttonPrimary = 'portal-button';

export const buttonSecondary = 'portal-button secondary';

export const buttonQuiet =
  'inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-brand-soft ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

export function PageHeader({ title, description, actions }) {
  return (
    <header className="portal-page-heading">
      <div>
        <p className="portal-eyebrow">SCHEDULES</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Field({ label, htmlFor, hint, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const TONES = {
  error: 'border-danger/30 bg-danger-soft text-danger',
  success: 'border-success/30 bg-success-soft text-success',
  info: 'border-brand/20 bg-brand-soft text-brand',
};

export function Notice({ tone = 'info', title, children, action }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}
    >
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function ErrorNotice({ error, onRetry }) {
  return (
    <Notice
      tone="error"
      title="Something went wrong"
      action={
        onRetry && (
          <button type="button" className={buttonQuiet} onClick={onRetry}>
            Try again
          </button>
        )
      }
    >
      {error?.message ?? 'Unknown error'}
    </Notice>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-white px-6 py-12 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading' }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label={label}>
      <div className="h-6 w-1/3 rounded bg-line/70 motion-safe:animate-pulse" />
      <div className="h-40 rounded-lg bg-line/50 motion-safe:animate-pulse" />
    </div>
  );
}

export function StatusPill({ published }) {
  return published ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
      <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
      Published
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-0.5 text-xs font-semibold text-muted ring-1 ring-line">
      <span className="size-1.5 rounded-full bg-muted" aria-hidden="true" />
      Draft
    </span>
  );
}

// Shown while no term can be selected yet.
export function NeedsTerm() {
  return (
    <EmptyState title="No academic term to show">
      Schedules are organised by term. Once an administrator creates an academic term, pick it
      at the top of this page.
    </EmptyState>
  );
}
