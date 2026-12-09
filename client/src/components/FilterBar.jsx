import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import DraftInput from './DraftInput'
import { readDateBox } from './dateInput.js'
import './FilterDrawer.css'

// A date box reports a half-typed date as an empty value; readDateBox tells that apart from a cleared box.
const readDateInput = (input) => readDateBox({ value: input.value, badInput: input.validity.badInput })

// Search, a side drawer for filters, and removable chips for active selections.
// Each field is { key, label, all, value, options: [{ value, text }] }; `emptyValue` is what "no filter" looks like.
// Date and time fields use native inputs. A field can override its reset value with `defaultValue`.
// Leave out `onSearch` to hide the search box; `clearLabel` renames the button that removes everything.
// Options for the search box, all off or unchanged unless a page asks for them:
//   searchDelay      wait this many milliseconds after the last keystroke before searching (Enter searches at once).
//   searchChip       show a removable chip for the active search, like the filters have.
//   searchLabel      what a screen reader calls the box (default "Search students").
//   searchMaxLength  the most characters the box accepts.
export default function FilterBar({
  search = '', onSearch, placeholder, fields, emptyValue = '', onChange, onClear, clearLabel = 'Clear all',
  searchDelay = 0, searchChip = false, searchLabel = 'Search', searchMaxLength, toolbarContent,
  filterButtonVariant = 'secondary',
}) {
  const [open, setOpen] = useState(false)
  const panel = useRef(null)
  const trigger = useRef(null)
  // Each press of the clear button starts the search box afresh, so text typed but not yet searched is dropped too.
  const [clearCount, setClearCount] = useState(0)
  const panelId = useId()
  const resetValue = (field) => field.defaultValue ?? emptyValue
  const active = fields.filter((field) => field.value !== resetValue(field))
  const anythingSet = search !== '' || active.length > 0
  const searchText = searchChip && onSearch ? search.trim() : ''

  useEffect(() => {
    if (!open) return
    panel.current?.querySelector('select, input')?.focus()
    function handleEscape(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open])

  function clearAll() {
    setClearCount(count => count + 1)
    onClear()
  }

  function closePanel() {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <div className={`filter-bar${open ? ' is-open' : ''}`}>
      <div className="toolbar">
        {onSearch && (
          <label className="search-field">
            <Icon name="search" />
            <DraftInput key={clearCount} type="search" aria-label={searchLabel} placeholder={placeholder} maxLength={searchMaxLength} value={search} delay={searchDelay} onCommit={onSearch} />
          </label>
        )}
        {toolbarContent}
        <button type="button" className={`btn btn-${filterButtonVariant}`} ref={trigger} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(previous => !previous)}>
          <Icon name="filter" />Filters{active.length > 0 && <span className="filter-count">{active.length}</span>}
        </button>
        {anythingSet && <button type="button" className="btn btn-ghost" onClick={clearAll}>{clearLabel}</button>}
      </div>

      {open && createPortal(<aside ref={panel} className="filter-drawer" id={panelId} aria-labelledby={`${panelId}-title`}>
        <header className="filter-drawer__header">
          <div className="filter-drawer__heading"><Icon name="sliders" /><div>
            <h2 id={`${panelId}-title`}>Filters</h2>
          </div></div>
          <button type="button" className="icon-button" aria-label="Close filters" onClick={closePanel}><Icon name="close" /></button>
        </header>
        <div className="filter-drawer__body">
          {fields.map((field) => (
            <label className="field" key={field.key}>
              <span className="field-label">{field.label}</span>
              {field.type === 'date' || field.type === 'time' ? (
                <>
                  <DraftInput
                    type={field.type} value={field.value} min={field.min} max={field.max} disabled={field.disabled}
                    read={field.type === 'date' ? readDateInput : undefined} onCommit={(next) => onChange(field.key, next)}
                    aria-describedby={!field.value && field.all ? `${panelId}-${field.key}-empty` : undefined}
                  />
                  {!field.value && field.all && <small className="muted" id={`${panelId}-${field.key}-empty`}>{field.all}</small>}
                </>
              ) : (
                <select value={field.value} disabled={field.disabled} onChange={(event) => onChange(field.key, event.target.value)}>
                  {(field.all !== undefined || field.defaultValue === undefined) && <option value={resetValue(field)}>{field.all}</option>}
                  {field.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
                </select>
              )}
            </label>
          ))}
        </div>
        <footer className="filter-drawer__footer">
          <button type="button" className="btn btn-secondary" disabled={!anythingSet} onClick={clearAll}>{clearLabel}</button>
        </footer>
      </aside>, document.body)}

      {(active.length > 0 || searchText) && (
        <ul className="chip-row" aria-label="Active filters">
          {searchText && (
            <li>
              <button type="button" className="chip" onClick={() => onSearch('')} aria-label="Remove filter: Search">
                Search: “{searchText}”
                <Icon name="close" />
              </button>
            </li>
          )}
          {active.map((field) => (
            <li key={field.key}>
              <button type="button" className="chip" onClick={() => onChange(field.key, resetValue(field))} aria-label={`Remove filter: ${field.label}`}>
                {field.label}: {field.options?.find((option) => option.value === field.value)?.text || field.value}
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
