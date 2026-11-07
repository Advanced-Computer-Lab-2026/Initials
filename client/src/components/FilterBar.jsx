import { useId, useState } from 'react'
import Icon from './Icon'

// Search box, a "Filters" button that opens the filters in place, and a removable chip per active filter.
// Each field is { key, label, all, value, options: [{ value, text }] }; `emptyValue` is what "no filter" looks like.
export default function FilterBar({ search, onSearch, placeholder, fields, emptyValue = '', onChange, onClear, searchLabel = 'Search' }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const active = fields.filter((field) => field.value !== emptyValue)
  const anythingSet = search !== '' || active.length > 0

  return (
    <>
      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input type="search" aria-label={searchLabel} placeholder={placeholder} value={search} onChange={(event) => onSearch(event.target.value)} />
        </label>
        <button type="button" className="btn btn-secondary" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          <Icon name="filter" />Filters{active.length > 0 && <span className="filter-count">{active.length}</span>}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClear} disabled={!anythingSet}>Clear all</button>
      </div>

      <div className="filter-panel" id={panelId} hidden={!open}>
        <div className="form-grid">
          {fields.map((field) => (
            <label className="field" key={field.key}>
              <span className="field-label">{field.label}</span>
              {field.type === 'date'
                ? <input type="date" value={field.value} onChange={(event) => onChange(field.key, event.target.value)} />
                : <select value={field.value} onChange={(event) => onChange(field.key, event.target.value)}>
                  <option value={emptyValue}>{field.all}</option>
                  {field.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
                </select>}
            </label>
          ))}
        </div>
      </div>

      {active.length > 0 && (
        <ul className="chip-row" aria-label="Active filters">
          {active.map((field) => (
            <li key={field.key}>
              <button type="button" className="chip" onClick={() => onChange(field.key, emptyValue)} aria-label={`Remove filter: ${field.label}`}>
                {field.label}: {field.options.find((option) => option.value === field.value)?.text || field.value}
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
