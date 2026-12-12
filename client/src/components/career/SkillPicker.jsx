import { useRef, useState } from 'react'

export default function SkillPicker({ skills, selectedIds, onToggle, open, onOpenChange }) {
  const [search, setSearch] = useState('')
  const input = useRef(null)
  const query = search.trim().toLowerCase()
  const visibleSkills = skills.filter(({ name }) => name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="career-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) onOpenChange(false)
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        input.current.focus()
        onOpenChange(false)
      }
    }}>
      <div className="career-picker-input">
        <label className="sr-only" htmlFor="career-skill-search">Search skills</label>
        <input ref={input} id="career-skill-search" type="search" value={search}
          placeholder="Search and add skills…" onFocus={() => onOpenChange(true)}
          onClick={() => onOpenChange(true)} onChange={(event) => {
            setSearch(event.target.value)
            onOpenChange(true)
          }} />
        <button type="button" aria-label="Browse skills" aria-expanded={open} aria-controls="career-skill-options"
          onClick={() => onOpenChange(!open)}>⌄</button>
      </div>
      <div id="career-skill-options" className="career-options" hidden={!open}>
        <fieldset>
          <legend className="sr-only">Available skills</legend>
          {visibleSkills.length ? visibleSkills.map(({ _id, name }) => (
            <label key={_id} onMouseDown={(event) => { if (event.target === event.currentTarget) event.preventDefault() }}>
              <input type="checkbox" checked={selectedIds.includes(_id)} onChange={() => onToggle(_id)} />
              {name}
            </label>
          )) : <p className="career-context" role="status">No skills match your search.</p>}
        </fieldset>
      </div>
    </div>
  )
}
