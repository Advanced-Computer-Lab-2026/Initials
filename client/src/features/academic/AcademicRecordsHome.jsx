import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { PageHeader } from '../../components/ui'

const RECORDS = [
  { to: '/course-progress', icon: 'check', title: 'Course progress', text: 'GPA, credits, and remaining courses.' },
  { to: '/transcript', icon: 'records', title: 'Yearly transcript', text: 'View or download grades by year.' },
]

export default function AcademicRecordsHome() {
  return (
    <div className="page page-narrow">
      <PageHeader title="Academic records" />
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
