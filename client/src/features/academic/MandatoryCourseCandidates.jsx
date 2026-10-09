import { useAcademicResource } from './useAcademicResource'
import { ResourceStatus } from './AcademicShared'

const reasonLabels = { failed: 'Failed', unattended: 'Unattended' }

export default function MandatoryCourseCandidates({ studentId, request }) {
  const path = `students/${encodeURIComponent(studentId)}/mandatory-courses`
  const resource = useAcademicResource(path, request)
  return <section className="academic-section academic-mandatory-candidates" aria-labelledby="mandatory-candidates-heading">
    <h2 id="mandatory-candidates-heading">Mandatory-course candidates</h2>
    <p className="academic-help">Failed and previously unattended required courses, excluding approved removals.</p>
    <ResourceStatus resource={resource} label="mandatory-course candidates" />
    {resource.data && (resource.data.candidates.length === 0 ?
      <p className="academic-empty">No mandatory-course candidates remain for this student.</p> :
      <div className="academic-table-scroll"><table>
        <caption>{resource.data.student.fullName}: mandatory-course candidates</caption>
        <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Reason</th></tr></thead>
        <tbody>{resource.data.candidates.map(course => <tr key={course.id}>
          <td><strong>{course.code}</strong><span>{course.name}</span></td>
          <td>{course.creditHours}</td>
          <td>{course.reasons.map(reason => reasonLabels[reason] || reason).join(', ')}</td>
        </tr>)}</tbody>
      </table></div>)}
  </section>
}
