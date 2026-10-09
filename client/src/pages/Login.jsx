import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homePathForUser } from '../utils/roleHome'
import { Notice } from '../components/ui'
import AuthLayout from './AuthLayout'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(location.state?.message || '')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const user = await login(email.trim(), password)
      navigate(homePathForUser(user), { replace: true })
    } catch (err) {
      // The server sends the same "Invalid credentials" for an unknown email and a wrong password.
      setError(err.response?.data?.message || 'We couldn’t sign you in. Check your connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Sign in" intro="Use your GUC email address.">
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {error && <Notice tone="error">{error}</Notice>}

        <div className="field">
          <label className="field-label" htmlFor="login-email">GUC email</label>
          <input id="login-email" type="email" autoComplete="email" placeholder="name@student.guc.edu.eg" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="login-password">Password</label>
          <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>

        <div className="auth-links"><Link to="/forgot-password">Forgot your password?</Link></div>
      </form>
    </AuthLayout>
  )
}
