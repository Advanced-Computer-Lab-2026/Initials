// Shared presentation helpers used by requirements 54, 55, and 61.
const examLabels = { regular: 'Regular', 'first-makeup': 'First makeup', 'second-makeup': 'Second makeup' }

export function ResourceStatus({ resource, label }) {
  if (resource.loading) return <p role="status" className="academic-notice">Loading {label}…</p>
  if (resource.error) return <div role="alert" className="academic-notice academic-error">
    <p>{resource.error}</p><button type="button" onClick={resource.retry}>Try again</button>
  </div>
  return null
}

export function AttemptTable({ attempts, showTerm = true, caption }) {
  return <div className="academic-table-scroll"><table>
    <caption>{caption}</caption>
    <thead><tr><th scope="col">Course</th>{showTerm && <th scope="col">Term</th>}
      <th scope="col">Attempt</th><th scope="col">Exam</th><th scope="col">Final course grade</th><th scope="col">Outcome</th>
    </tr></thead>
    <tbody>{attempts.map(attempt => <tr key={attempt.id}>
      <td><strong>{attempt.course.code}</strong><span>{attempt.course.name}</span></td>
      {showTerm && <td>{attempt.academicYear}<span>{attempt.season}</span></td>}
      <td>{attempt.attemptNumber}</td><td>{examLabels[attempt.examType]}</td>
      <td>{attempt.finalGrade ?? 'Not available'}</td><td className="academic-outcome">{attempt.outcome}</td>
    </tr>)}</tbody>
  </table></div>
}
