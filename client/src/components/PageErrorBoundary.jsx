import { Component } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'

export default class PageErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('Page rendering failed', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <section className="page-recovery" role="alert" aria-labelledby="page-recovery-title">
      <Icon name="alert" />
      <h1 id="page-recovery-title">This page could not be displayed</h1>
      <p>Reload the page to try again, or return to Home.</p>
      <div className="page-recovery-actions">
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
        <Link className="btn btn-secondary" to={this.props.homeTo || '/'}>Go to Home</Link>
      </div>
    </section>
  }
}
