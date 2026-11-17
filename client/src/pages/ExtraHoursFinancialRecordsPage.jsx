import { PageHeader } from '../components/ui'
import ExtraHoursFinancialRecords from '../features/student-details/ExtraHoursFinancialRecords'

export default function ExtraHoursFinancialRecordsPage() {
  return <div className="page stack">
    <PageHeader title="Financial records" description="Student payments and deferred charges." />
    <ExtraHoursFinancialRecords />
  </div>
}
