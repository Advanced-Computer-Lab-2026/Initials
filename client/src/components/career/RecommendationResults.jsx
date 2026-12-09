import { EmptyState } from '../ui'

function ElectiveRow({ elective }) {
  const { code, name, completed, score, explanation, matchedSkills, missingPrerequisites } = elective
  return (
    <li className="career-elective">
      <div>
        <span className="career-code">{code}{completed && ' · Completed'}</span>
        <h3>{name}</h3>
        {matchedSkills.length > 0 && (
          <p className="career-matched">{matchedSkills.map((skill) => skill.name).join(' · ')}</p>
        )}
        {missingPrerequisites?.length > 0 && (
          <p className="career-prerequisites">
            <strong>Still needed:</strong> {missingPrerequisites.map((course) => `${course.code} ${course.name}`).join(', ')}
          </p>
        )}
      </div>
      <div className="career-score">
        <strong>{score ?? 0}% match</strong>
        <progress
          max="100"
          value={score ?? 0}
          aria-label={`Skill match for ${name}`}
          aria-valuetext={score === null ? '0% match. No skills selected.' : undefined}
        />
        {score !== null && <small>{explanation}</small>}
      </div>
    </li>
  )
}

export default function RecommendationResults({ result }) {
  const { eligible, blocked, message } = result
  const electives = [...eligible, ...blocked].sort((a, b) =>
    (b.score ?? 0) - (a.score ?? 0) || a.code.localeCompare(b.code, undefined, { numeric: true }),
  )
  if (!electives.length) {
    return <EmptyState title="No electives for this path" boxed={false}>{message}</EmptyState>
  }

  return (
    <ul className="career-electives" role="list">
      {electives.map((elective) => <ElectiveRow key={elective.courseId} elective={elective} />)}
    </ul>
  )
}
