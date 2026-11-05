import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import api from '../api/axios'
import { Notice } from '../components/ui'
import AuthLayout from './AuthLayout'

const MIN_PASSWORD_LENGTH = 8

// Requirement 2: the user types the one-time code from their email, then a new password.
export default function ResetPassword() {
  const location = useLocation()
  // The email is carried over from the previous page so it does not have to be typed twice.
  const [email, setEmail] = useState(location.state?.email || '')
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter your GUC email address.')
      return
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit code from your email.')
      return
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Choose a password with at least ${MIN_PASSWORD_LENGTH} characters.`)
      return
    }
    if (newPassword !== confirmPassword) {
      setError('The two passwords don’t match. Type the new password again.')
      return
    }

    setSubmitting(true)
    try {
      // The page shows its own confirmation, so the automatic toast is switched off.
      await api.post('/auth/reset-password', { email: email.trim(), otp: otp.trim(), newPassword }, { feedback: false })
      setDone(true)
    } catch (err) {
      setError(err.response?.data?.message || 'Your password could not be changed. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <AuthLayout title="Password changed">
        <div className="stack">
          <Notice tone="success">Your new password is saved. You can sign in with it now.</Notice>
          <Link className="btn btn-primary btn-block" to="/login">Go to sign in</Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Choose a new password" intro="Enter the 6-digit code from your email, then your new password.">
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {error && <Notice tone="error">{error}</Notice>}

        <div className="field">
          <label className="field-label" htmlFor="reset-email">GUC email</label>
          <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reset-otp">6-digit code</label>
          <input id="reset-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-describedby="reset-otp-hint" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))} required />
          <p className="field-hint" id="reset-otp-hint">The code works once and expires 15 minutes after it was sent.</p>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reset-password">New password</label>
          <input id="reset-password" type="password" autoComplete="new-password" aria-describedby="reset-password-hint" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
          <p className="field-hint" id="reset-password-hint">At least {MIN_PASSWORD_LENGTH} characters.</p>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reset-confirm">Confirm new password</label>
          <input id="reset-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Change password'}
        </button>

        <div className="auth-links">
          <Link to="/forgot-password">Send a new code</Link>
          <Link to="/login">Back to sign in</Link>
        </div>
      </form>
    </AuthLayout>
  )
}
