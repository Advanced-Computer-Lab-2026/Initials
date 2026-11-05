import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import AcademicHistory from './AcademicHistory'

// Requirement 54 page: student summary and completed, current, and remaining courses.
export default function CourseProgressPage({ studentId = 'me', backTo = '/academic-records', backLabel = 'Back to academic records', request }) {
  return (
    <div className="page">
      <PageHeader
        backTo={backTo}
        backLabel={backLabel}
        title="Course progress"
        description="Your GPA and hours so far, and the courses you have completed, are taking now, and still need."
        actions={<Link to="/transcript" className="btn btn-secondary">Yearly transcript</Link>}
      />
      <div className="stack"><AcademicHistory key={studentId} studentId={studentId} request={request} /></div>
    </div>
  )
}
