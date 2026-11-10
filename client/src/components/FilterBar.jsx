import { useId, useState } from 'react'
import Icon from './Icon'
import DraftInput from './DraftInput'
import { readDateBox } from './dateInput.js'

// A date box reports a half-typed date as an empty value; readDateBox tells that apart from a cleared box.
const readDateInput = (input) => readDateBox({ value: input.value, badInput: input.validity.badInput })

// Search box, a "Filters" button that opens the filters in place, and a removable chip per active filter.
// Each field is { key, label, all, value, options: [{ value, text }] }; `emptyValue` is what "no filter" looks like.
// A field with `type: 'date'` is a date picker instead (its value is 2026-11-05, and it may carry `min` and `max`).
// Leave out `onSearch` to hide the search box; `clearLabel` renames the button that removes everything.
// Options for the search box, all off or unchanged unless a page asks for them:
//   searchDelay      wait this many milliseconds after the last keystroke before searching (Enter searches at once).
//   searchChip       show a removable chip for the active search, like the filters have.
//   searchLabel      what a screen reader calls the box (default "Search students").
//   searchMaxLength  the most characters the box accepts.
export default function FilterBar({
  search = '', onSearch, placeholder, fields, emptyValue = '', onChange, onClear, clearLabel = 'Clear all',
  searchDelay = 0, searchChip = false, searchLabel = 'Search students', searchMaxLength,
}) {
  const [open, setOpen] = useState(false)
  // Each press of the clear button starts the search box afresh, so text typed but not yet searched is dropped too.
  const [clearCount, setClearCount] = useState(0)
  const panelId = useId()
  const active = fields.filter((field) => field.value !== emptyValue)
  const anythingSet = search !== '' || active.length > 0
  const searchText = searchChip && onSearch ? search.trim() : ''

  return (
    <>
      <div className="toolbar">
        {onSearch && (
          <label className="search-field">
            <Icon name="search" />
            <DraftInput key={clearCount} type="search" aria-label={searchLabel} placeholder={placeholder} maxLength={searchMaxLength} value={search} delay={searchDelay} onCommit={onSearch} />
          </label>
        )}
        <button type="button" className="btn btn-secondary" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          <Icon name="filter" />Filters{active.length > 0 && <span className="filter-count">{active.length}</span>}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => { setClearCount((count) => count + 1); onClear() }} disabled={!anythingSet}>{clearLabel}</button>
      </div>

      <div className="filter-panel" id={panelId} hidden={!open}>
        <div className="form-grid">
          {fields.map((field) => (
            <label className="field" key={field.key}>
              <span className="field-label">{field.label}</span>
              {field.type === 'date' ? (
                <DraftInput type="date" value={field.value} min={field.min} max={field.max} read={readDateInput} onCommit={(next) => onChange(field.key, next)} />
              ) : (
                <select value={field.value} onChange={(event) => onChange(field.key, event.target.value)}>
                  <option value={emptyValue}>{field.all}</option>
                  {field.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
                </select>
              )}
            </label>
          ))}
        </div>
      </div>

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
              <button type="button" className="chip" onClick={() => onChange(field.key, emptyValue)} aria-label={`Remove filter: ${field.label}`}>
                {field.label}: {field.options?.find((option) => option.value === field.value)?.text || field.value}
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
