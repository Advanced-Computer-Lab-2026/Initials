// One card per career path. Radio buttons, so only one can be chosen and arrow keys work.
export default function PathSelector({ paths, selectedId, onSelect }) {
  return (
    <fieldset className="career-fieldset">
      <legend>1. Choose a career path</legend>
      <div className="career-path-list">
        {paths.map((path) => (
          <label key={path._id} className="career-path-option">
            <input
              type="radio"
              name="career-path"
              value={path._id}
              checked={path._id === selectedId}
              onChange={() => onSelect(path._id)}
            />
            <span>
              <strong>{path.name}</strong>
              <small>{path.description}</small>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
