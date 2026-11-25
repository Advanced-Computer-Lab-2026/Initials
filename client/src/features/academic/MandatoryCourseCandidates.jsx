import DataTable from '../../components/DataTable'
import { EmptyState } from '../../components/ui'
import { useAcademicResource } from './useAcademicResource'
import { CourseCell, ResourceStatus } from './AcademicShared'

const reasonLabels = { failed: 'Failed', unattended: 'Not attended' }

export default function MandatoryCourseCandidates({ studentId, request }) {
  const path = `students/${encodeURIComponent(studentId)}/mandatory-courses`
  const resource = useAcademicResource(path, request)
  return (
    <section className="panel" aria-labelledby="mandatory-candidates-heading">
      <div className="panel-header">
        <h2 id="mandatory-candidates-heading">Required courses</h2>
      </div>
      <ResourceStatus resource={resource} label="mandatory courses" />
      {resource.data && (resource.data.candidates.length === 0
        ? <EmptyState boxed={false} title="No mandatory courses">This student has no failed or unattended required courses.</EmptyState>
        : (
          <DataTable flush paginate defaultPageSize={5} pageSizes={[5, 10, 20]} noun="courses">
            <caption>{resource.data.student.fullName}: mandatory courses</caption>
            <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Reason</th></tr></thead>
            <tbody>{resource.data.candidates.map((course) => (
              <tr key={course.id}>
                <CourseCell course={course} />
                <td>{course.creditHours}</td>
                <td>{course.reasons.map((reason) => reasonLabels[reason] || reason).join(', ')}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        ))}
    </section>
  )
}
