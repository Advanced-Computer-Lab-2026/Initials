export default function AuthLayout({ title, intro, children }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <div className="app-brand auth-brand">
          <span className="app-brand-mark" aria-hidden="true">GUC</span>
          <span>
            <span className="app-brand-name">GUC Portal</span>
            <span className="app-brand-role">Campus workspace</span>
          </span>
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
