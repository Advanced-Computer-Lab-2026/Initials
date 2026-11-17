import NotificationCenter from '../components/NotificationCenter'
import { PageHeader } from '../components/ui'

export default function Notifications() {
  return (
    <div className="page page-narrow">
      <PageHeader title="Notifications" description="Opening a notification marks it as read." />
      <NotificationCenter fullPage />
    </div>
  )
}
