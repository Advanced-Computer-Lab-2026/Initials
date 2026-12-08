// Checkboxes for the chosen path's skills only. There is no free-text input.
export default function SkillPicker({ skills, selectedIds, onToggle }) {
  return (
    <fieldset className="career-fieldset">
      <legend>2. Pick the skills you are interested in</legend>
      <div className="choice-grid">
        {skills.map((skill) => (
          <label key={skill._id} className="choice">
            <input type="checkbox" checked={selectedIds.includes(skill._id)} onChange={() => onToggle(skill._id)} />
            {skill.name}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
