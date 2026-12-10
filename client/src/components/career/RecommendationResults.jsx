import { EmptyState } from '../ui'

function ElectiveRow({ elective }) {
  const { code, name, completed, score, explanation, matchedSkills, missingSkills = [], missingPrerequisites } = elective
  return (
    <li className="career-elective">
      <span className="career-code">{code}</span>
      <div className="career-elective-details">
        <div className="career-elective-title">
          <h3>{name}</h3>
          {completed && <span className="career-completed">Completed</span>}
        </div>
        {matchedSkills.length > 0 && (
          <p className="career-matched"><strong>Matched skills</strong> {matchedSkills.map((skill) => skill.name).join(', ')}</p>
        )}
        {missingSkills.length > 0 && (
          <p className="career-matched">
            <strong>{score === null ? 'Skills for this elective' : 'Missing skills'}</strong> {missingSkills.map((skill) => skill.name).join(', ')}
          </p>
        )}
        {missingPrerequisites?.length > 0 && (
          <p className="career-prerequisites">
            <strong>Prerequisites required:</strong> {missingPrerequisites.map((course) => `${course.code} ${course.name}`).join(', ')}
          </p>
        )}
      </div>
      {score !== null && (
        <div className="career-score">
          <strong>{score}% match</strong>
          <progress max="100" value={score} aria-label={`Skill match for ${name}`} />
          <small>{explanation}</small>
        </div>
      )}
    </li>
  )
}

function ElectiveList({ electives }) {
  const sorted = [...electives].sort((a, b) =>
    (b.score ?? 0) - (a.score ?? 0) || a.code.localeCompare(b.code, undefined, { numeric: true }),
  )
  return (
    <ul className="career-electives" role="list">
      {sorted.map((elective) => <ElectiveRow key={elective.courseId} elective={elective} />)}
    </ul>
  )
}

export default function RecommendationResults({ result }) {
  const { eligible, blocked, message } = result
  const electives = [...eligible, ...blocked]
  if (!electives.length) {
    return <EmptyState title="No electives for this path" boxed={false}>{message}</EmptyState>
  }

  return <ElectiveList electives={electives} />
}
