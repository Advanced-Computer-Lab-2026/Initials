import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import './Login.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <h1 className="login-title">Forgot password</h1>

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        {sent ? (
          <>
            <p className="login-success" role="status">
              If an account exists for that email, a reset code has been sent. It expires in 10
              minutes.
            </p>
            <Link className="login-link" to="/reset-password" state={{ email: email.trim() }}>
              Enter your code
            </Link>
          </>
        ) : (
          <>
            <label className="login-label" htmlFor="forgot-email">
              Email
            </label>
            <input
              id="forgot-email"
              className="login-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <button className="login-button" type="submit" disabled={submitting}>
              {submitting ? 'Sending…' : 'Send reset code'}
            </button>
          </>
        )}

        <Link className="login-link" to="/login">
          Back to sign in
        </Link>
      </form>
    </main>
  );
}
