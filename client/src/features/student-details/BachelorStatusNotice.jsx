import Icon from '../../components/Icon'
import './BachelorProjectCard.css'

export default function BachelorStatusNotice({ title, children, hint }) {
  return <div className="bachelor-status-notice" role="status">
    <span className="bachelor-status-icon"><Icon name="info" /></span>
    <div>
      <h3>{title}</h3>
      <p>{children}</p>
      {hint && <p className="bachelor-status-hint">{hint}</p>}
    </div>
  </div>
}
