import { Badge, EmptyState } from '../ui'

function ElectiveCard({ elective }) {
  return (
    <li className="panel career-card">
      <div className="career-card-top">
        <div>
          <span className="career-code">{elective.code}</span>
          <h3>{elective.name}</h3>
        </div>
        {/* The score is null when no skills are ticked, so there is no badge then. */}
        {elective.score !== null && <Badge tone="success">{elective.score}% match</Badge>}
      </div>
      {elective.matchedSkills.length > 0 && (
        <ul className="chip-row" aria-label="Matched skills">
          {elective.matchedSkills.map((skill) => <li key={skill._id} className="chip">{skill.name}</li>)}
        </ul>
      )}
      <p className="career-explanation">{elective.explanation}</p>
      {elective.missingPrerequisites && (
        <p className="career-missing">
          <strong>Missing:</strong> {elective.missingPrerequisites.map((course) => `${course.code} ${course.name}`).join(', ')}
        </p>
      )}
    </li>
  )
}

function ElectiveSection({ title, electives, emptyText }) {
  return (
    <section>
      <h2 className="section-title">{title} ({electives.length})</h2>
      {electives.length === 0
        ? <p className="section-note">{emptyText}</p>
        : <ul className="career-cards">{electives.map((elective) => <ElectiveCard key={elective.courseId} elective={elective} />)}</ul>}
    </section>
  )
}

export default function RecommendationResults({ result }) {
  const { eligible, blocked, message } = result
  if (!eligible.length && !blocked.length) {
    return <EmptyState title="No matching electives">{message}</EmptyState>
  }
  return (
    <div className="stack">
      <ElectiveSection title="Eligible electives" electives={eligible} emptyText="You do not meet the prerequisites of any matching elective yet." />
      {blocked.length > 0 && <ElectiveSection title="Requires prerequisites" electives={blocked} />}
    </div>
  )
}
