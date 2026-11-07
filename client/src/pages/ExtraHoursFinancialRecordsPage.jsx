import { PageHeader } from '../components/ui'
import ExtraHoursFinancialRecords from '../features/student-details/ExtraHoursFinancialRecords'

export default function ExtraHoursFinancialRecordsPage() {
  return <div className="page stack">
    <PageHeader title="Extra-hours financial records" description="Review every student's payment and deferred-charge record." />
    <ExtraHoursFinancialRecords />
  </div>
}
