import Icon from '../../../components/Icon'

export default function GroupSaveFeedback({ issues, error, children }) {
  const messages = error ? [error.message] : issues
  return messages.length > 0 ? (
    <div className="group-validation" role={error ? 'alert' : 'status'}>
      <strong>Before you save</strong>
      <ul>{messages.map((message, index) => <li key={`${index}-${message}`}><Icon name="info" /><span>{message}</span></li>)}</ul>
    </div>
  ) : <p className="group-save-ready"><Icon name="check" />{children}</p>
}
