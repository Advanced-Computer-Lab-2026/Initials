import NotificationCenter from '../components/NotificationCenter'
import { PageHeader } from '../components/ui'

export default function Notifications() {
  return (
    <div className="page page-narrow">
      <PageHeader title="Notifications" description="Select a notification to mark it as read and open what it refers to." />
      <NotificationCenter fullPage />
    </div>
  )
}
