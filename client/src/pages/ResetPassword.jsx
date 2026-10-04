import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api/axios';
import './Login.css';

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPassword() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', {
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <main className="login-page">
        <div className="login-card">
          <h1 className="login-title">Reset password</h1>
          <p className="login-success" role="status">
            Your password has been reset. You can now sign in.
          </p>
          <Link className="login-link" to="/login">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <h1 className="login-title">Reset password</h1>

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <label className="login-label" htmlFor="reset-email">
          Email
        </label>
        <input
          id="reset-email"
          className="login-input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label className="login-label" htmlFor="reset-otp">
          6-digit code
        </label>
        <input
          id="reset-otp"
          className="login-input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          required
        />

        <label className="login-label" htmlFor="reset-password">
          New password
        </label>
        <input
          id="reset-password"
          className="login-input"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
        />

        <label className="login-label" htmlFor="reset-confirm">
          Confirm new password
        </label>
        <input
          id="reset-confirm"
          className="login-input"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />

        <button className="login-button" type="submit" disabled={submitting}>
          {submitting ? 'Resetting…' : 'Reset password'}
        </button>

        <Link className="login-link" to="/forgot-password">
          Request a new code
        </Link>
      </form>
    </main>
  );
}
