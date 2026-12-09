import Icon from '../Icon'

export default function PathSelector({ paths, selectedId, onSelect }) {
  if (!selectedId) {
    return (
      <section className="career-path-field" aria-labelledby="career-choose-heading">
        <h2 id="career-choose-heading">Choose a path</h2>
        <ul className="career-path-tiles" role="list">
          {paths.map(({ _id, name, description }) => (
            <li key={_id}>
              <button
                className="career-path-tile"
                type="button"
                onClick={() => onSelect(_id)}
                aria-labelledby={`career-path-name-${_id}`}
                aria-describedby={description ? `career-path-detail-${_id}` : undefined}
              >
                <span>
                  <strong id={`career-path-name-${_id}`}>{name}</strong>
                  {description && <small id={`career-path-detail-${_id}`}>{description}</small>}
                </span>
                <Icon name="chevron-right" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  const description = paths.find((path) => path._id === selectedId)?.description
  return (
    <section className="career-path-field" aria-labelledby="career-choose-heading">
      <h2 id="career-choose-heading"><label htmlFor="career-path-choice">Career path</label></h2>
      <select
        id="career-path-choice"
        value={selectedId}
        onChange={(event) => onSelect(event.target.value)}
        aria-describedby={description ? 'career-path-description' : undefined}
      >
        {paths.map((path) => <option key={path._id} value={path._id}>{path.name}</option>)}
      </select>
      {description && <p className="career-context" id="career-path-description">{description}</p>}
    </section>
  )
}
