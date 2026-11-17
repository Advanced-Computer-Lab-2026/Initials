import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import AcademicTranscript from './AcademicTranscript'

export default function YearlyTranscriptPage({ studentId = 'me', backTo = '/academic-records', backLabel = 'Back to academic records', request }) {
  return (
    <div className="page">
      <PageHeader
        backTo={backTo}
        backLabel={backLabel}
        title="Yearly transcript"
        description="Choose a year to view or download grades."
        actions={<Link to="/course-progress" className="btn btn-secondary">Course progress</Link>}
      />
      <AcademicTranscript studentId={studentId} request={request} />
    </div>
  )
}
