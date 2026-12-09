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
  if (!eligible.length && !blocked.length) {
    return <EmptyState title="No electives for this path" boxed={false}>{message}</EmptyState>
  }

  const noSkillMatches = [...eligible, ...blocked].every((elective) => elective.score === 0)
  return (
    <>
      {noSkillMatches && <p className="career-context">None of these electives match the selected skills.</p>}
      {eligible.length > 0 && <ElectiveList electives={eligible} />}
      {blocked.length > 0 && (
        <section className="career-blocked" aria-labelledby="career-prerequisites-heading">
          <h3 id="career-prerequisites-heading">Requires prerequisites</h3>
          <ElectiveList electives={blocked} />
        </section>
      )}
    </>
  )
}
