import { Link } from 'react-router-dom'
import Icon from './Icon'

// Building blocks shared by every screen, so headings, messages and empty states look the same everywhere.

export function PageHeader({ title, description, actions, backTo, backLabel }) {
  return (
    <>
      {backTo && <Link to={backTo} className="back-link print:hidden"><Icon name="arrow-left" />{backLabel}</Link>}
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="page-header-actions print:hidden">{actions}</div>}
      </header>
    </>
  )
}

const NOTICE_ICON = { error: 'alert', success: 'check', info: 'info' }

export function Notice({ tone = 'info', title, children, action }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`notice notice-${tone}`}>
      <Icon name={NOTICE_ICON[tone]} />
      <div className="notice-body">
        {title && <p className="notice-title">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  )
}

// `error` may be an Error or a plain message.
export function ErrorNotice({ error, title = 'This could not be loaded', onRetry }) {
  const message = typeof error === 'string' ? error : error?.message
  return (
    <Notice
      tone="error"
      title={title}
      action={onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Try again</button>}
    >
      {message || 'Check your connection and try again.'}
    </Notice>
  )
}

export function EmptyState({ title, children, action, boxed = true }) {
  return (
    <div className={'state' + (boxed ? ' state-boxed' : '')}>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Loading({ label = 'Loading…' }) {
  return <div className="state" role="status"><span className="spinner" aria-hidden="true" />{label}</div>
}

export function Badge({ tone, plain, children }) {
  return <span className={'badge' + (tone ? ` badge-${tone}` : '') + (plain ? ' badge-plain' : '')}>{children}</span>
}

export function AccountStatus({ active }) {
  return <Badge tone={active ? 'success' : 'danger'}>{active ? 'Active' : 'Deactivated'}</Badge>
}

export function initialsOf(name) {
  return name?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'GU'
}

export const ROLE_LABELS = { administrator: 'Administrator', coordinator: 'Coordinator', dr: 'Instructor', ta: 'Teaching assistant', student: 'Student' }

// An advisor is not a role: it is a teaching assistant a coordinator has added to the advising system.
export const isAdvisor = (user) => user?.role === 'ta' && user.inAdvisingSystem === true
