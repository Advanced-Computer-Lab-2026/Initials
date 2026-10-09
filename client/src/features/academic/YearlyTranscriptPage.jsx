import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import AcademicTranscript from './AcademicTranscript'

// Requirement 55 page: attended-year selection and results, including makeup attempts.
export default function YearlyTranscriptPage({ studentId = 'me', backTo = '/academic-records', backLabel = 'Back to academic records', request }) {
  return (
    <div className="page">
      <PageHeader
        backTo={backTo}
        backLabel={backLabel}
        title="Yearly transcript"
        description="Choose an academic year to see your final grades for each term, then download them as a PDF."
        actions={<Link to="/course-progress" className="btn btn-secondary">Course progress</Link>}
      />
      <AcademicTranscript studentId={studentId} request={request} />
    </div>
  )
}
