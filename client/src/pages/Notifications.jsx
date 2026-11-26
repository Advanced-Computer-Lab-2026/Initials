import NotificationCenter from '../components/NotificationCenter'
import { PageHeader } from '../components/ui'

export default function Notifications() {
  return (
    <div className="page notifications-page">
      <PageHeader title="Notifications" />
      <NotificationCenter fullPage />
    </div>
  )
}
