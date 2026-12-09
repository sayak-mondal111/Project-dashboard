export default function GlobalLoading() {
  return (
    <div className="app-shell">
      <aside className="sidebar" aria-hidden="true">
        <div className="sidebar-brand">
          <span className="brand-text" style={{ opacity: 0.5 }}>ProjectHub</span>
        </div>
      </aside>
      <div className="main-wrapper">
        <header className="topbar" />
        <main className="page-content">
          <div className="card" style={{ padding: 24 }}>
            <div className="gm-reader-skeleton" style={{ padding: 0 }}>
              <div className="gm-skel-line title" />
              <div className="gm-skel-line med" />
              <div className="gm-skel-box" />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
