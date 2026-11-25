import DataTable from '../../components/DataTable'
import { Badge, ErrorNotice, Loading } from '../../components/ui'

const examLabels = { regular: 'Regular', 'first-makeup': 'First makeup', 'second-makeup': 'Second makeup' }

export function ResourceStatus({ resource, label }) {
  if (resource.loading) return <Loading label={`Loading ${label}…`} />
  if (resource.error) return <ErrorNotice error={resource.error} title={`The ${label} could not be loaded`} onRetry={resource.retry} />
  return null
}

export function CourseCell({ course }) {
  return <td><span className="cell-title">{course.code}</span><span className="cell-sub">{course.name}</span></td>
}

function outcomeTone(outcome) {
  const value = String(outcome).toLowerCase()
  if (value.includes('pass')) return 'success'
  if (value.includes('fail')) return 'danger'
  return 'neutral'
}

export function AttemptTable({ attempts, showTerm = true, caption }) {
  return (
    <DataTable paginate={attempts.length > 5} defaultPageSize={5} pageSizes={[5, 10, 20]} noun="attempts">
      <caption>{caption}</caption>
      <thead><tr>
        <th scope="col">Course</th>
        {showTerm && <th scope="col">Term</th>}
        <th scope="col">Attempt</th><th scope="col">Exam</th><th scope="col">Final grade</th><th scope="col">Outcome</th>
      </tr></thead>
      <tbody>{attempts.map((attempt) => (
        <tr key={attempt.id}>
          <CourseCell course={attempt.course} />
          {showTerm && <td>{attempt.season} {attempt.academicYear}</td>}
          <td>{attempt.attemptNumber}</td>
          <td>{examLabels[attempt.examType] || attempt.examType}</td>
          <td>{attempt.finalGrade ?? 'Not available'}</td>
          <td><Badge tone={outcomeTone(attempt.outcome)}>{attempt.outcome}</Badge></td>
        </tr>
      ))}</tbody>
    </DataTable>
  )
}
