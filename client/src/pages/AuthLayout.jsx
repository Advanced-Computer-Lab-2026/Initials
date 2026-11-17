export default function AuthLayout({ title, intro, children }) {
  return (
    <main className="auth-entry">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-identity"><span className="app-brand-mark" aria-hidden="true">GUC</span>GUC Portal</div>
        <h1 id="auth-title">{title}</h1>
        {intro && <p>{intro}</p>}
        {children}
      </section>
    </main>
  )
}
