import { useState } from 'react'

export default function SkillPicker({ pathName, skills, selectedIds, onToggle }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visibleSkills = skills.filter(({ name }) => name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="career-skill-picker">
      {skills.length > 0 ? (
        <>
          <div className="career-skill-toolbar">
            <label>
              <span className="sr-only">Search {pathName} skills</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search skills" />
            </label>
            <span className="career-context" role="status">{selectedIds.length} selected</span>
          </div>
          <fieldset className="career-fieldset">
            <legend className="sr-only">{pathName} skills</legend>
            {visibleSkills.length ? (
              <div className="career-skills">
                {visibleSkills.map((skill) => (
                  <label key={skill._id} className="career-skill">
                    <input type="checkbox" checked={selectedIds.includes(skill._id)} onChange={() => onToggle(skill._id)} />
                    {skill.name}
                  </label>
                ))}
              </div>
            ) : <p className="career-context" role="status">No skills match your search.</p>}
          </fieldset>
        </>
      ) : <p className="career-context">No skills have been listed for this path yet.</p>}
    </div>
  )
}
