import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import { Notice } from '../components/ui'
import AuthLayout from './AuthLayout'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (!email.trim()) {
      setError('Enter your GUC email address.')
      return
    }
    setSubmitting(true)
    try {
      // The page shows its own confirmation, so the automatic toast is switched off.
      await api.post('/auth/forgot-password', { email: email.trim() }, { feedback: false })
      setSent(true)
    } catch (err) {
      setError(err.response?.data?.message || 'The code could not be sent. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <AuthLayout title="Check your email">
        <div className="stack">
          {/* Worded the same whether or not the account exists, so the page never reveals who has one. */}
          <Notice tone="success">If an account exists for {email.trim()}, we sent it a 6-digit code. The code works once and expires in 15 minutes.</Notice>
          <Link className="btn btn-primary btn-block" to="/reset-password" state={{ email: email.trim() }}>Enter the code</Link>
          <p className="field-hint">Nothing in your inbox? Check the junk folder, or send the code again.</p>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => setSent(false)}>Send again</button>
          <div className="auth-links"><Link to="/login">Back to sign in</Link></div>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Reset your password" intro="Enter your GUC email and we’ll send you a 6-digit code.">
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {error && <Notice tone="error">{error}</Notice>}

        <div className="field">
          <label className="field-label" htmlFor="forgot-email">GUC email</label>
          <input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Sending…' : 'Send code'}
        </button>

        <div className="auth-links"><Link to="/login">Back to sign in</Link></div>
      </form>
    </AuthLayout>
  )
}
