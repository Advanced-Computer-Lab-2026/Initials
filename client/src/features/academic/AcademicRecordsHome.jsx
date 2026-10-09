import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { PageHeader } from '../../components/ui'

// Entry points for requirement 54 (course progress) and requirement 55 (yearly transcript).
const RECORDS = [
  { to: '/course-progress', icon: 'check', title: 'Course progress', text: 'Your GPA, the courses you have completed with their grades, what you are taking now, and what is left.' },
  { to: '/transcript', icon: 'records', title: 'Yearly transcript', text: 'Final grades for one academic year at a time, including repeated courses and makeup exams. Download as a PDF.' },
]

export default function AcademicRecordsHome() {
  return (
    <div className="page page-narrow">
      <PageHeader title="Academic records" description="Follow your progress through the curriculum, or look up your results year by year." />
      <section className="panel">
        <ul className="link-list">
          {RECORDS.map((record) => (
            <li key={record.to}>
              <Link to={record.to} className="link-row">
                <Icon name={record.icon} />
                <span><strong>{record.title}</strong><span>{record.text}</span></span>
                <Icon name="chevron-right" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
