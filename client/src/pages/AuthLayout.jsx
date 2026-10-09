// Shared frame for the sign-in and password pages: a short introduction beside the form.
export default function AuthLayout({ title, intro, children }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <div className="app-brand" style={{ padding: 0 }}>
          <span className="app-brand-mark" aria-hidden="true">GUC</span>
          <span className="app-brand-name">GUC Portal</span>
        </div>
        <div>
          <h2>Your term, one schedule at a time.</h2>
          <p>Weekly schedules, advising, academic records and course offerings for the German University in Cairo.</p>
        </div>
        <div className="auth-week" aria-hidden="true"><span /><span /><span /><span /><span /><span /></div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
          {children}
        </div>
      </main>
    </div>
  )
}
