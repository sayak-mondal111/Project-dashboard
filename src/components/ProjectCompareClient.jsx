'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { FolderKanban, GitCompareArrows } from 'lucide-react';
import AppShell from './AppShell';

function fmtDate(val) {
  if (!val) return '—';
  const s = String(val);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

export default function ProjectCompareClient({
  user,
  projects = [],
  tasks = [],
  workItems = [],
  dbConnected = false,
}) {
  const [selectedIds, setSelectedIds] = useState(() =>
    projects.slice(0, 3).map((p) => p.id)
  );
  const [seoProjectQuery, setSeoProjectQuery] = useState('');
  const [seoReports, setSeoReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportError, setReportError] = useState('');

  async function fetchSeoMonthlyReports() {
    setLoadingReports(true);
    setReportError('');
    try {
      const params = new URLSearchParams();
      if (seoProjectQuery.trim()) params.set('project', seoProjectQuery.trim());
      const res = await fetch(`/api/reports/seo-monthly?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch SEO reports');
      setSeoReports(data.reports || []);
    } catch (err) {
      setReportError(err?.message || 'Could not load SEO monthly reports.');
    } finally {
      setLoadingReports(false);
    }
  }

  const toggleProject = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const compared = useMemo(() => {
    return projects
      .filter((p) => selectedIds.includes(p.id))
      .map((p) => {
        const projTasks = tasks.filter((t) => Number(t.project_id) === Number(p.id));
        const completedTasks = projTasks.filter((t) => t.status === 'Completed').length;
        const projEmails = workItems.filter(
          (w) => String(w.project_label || '').toLowerCase() === String(p.name || '').toLowerCase()
        );
        const pendingEmails = projEmails.filter(
          (w) => w.work_status === 'pending' || w.work_status === 'in_progress'
        ).length;
        const completedEmails = projEmails.filter((w) => w.work_status === 'completed').length;

        return {
          ...p,
          totalTasks: projTasks.length,
          completedTasks,
          pendingEmails,
          completedEmails,
        };
      });
  }, [projects, selectedIds, tasks, workItems]);

  return (
    <AppShell
      user={user}
      gmailConnected={Boolean(user?.gmailConnected)}
      dbConnected={dbConnected}
    >
      <div className="page-header">
        <div>
          <h1 className="page-title">Project Comparison</h1>
          <p className="page-subtitle">
            Compare up to 4 projects side-by-side across deadlines, task progress, and email workload.
          </p>
        </div>
        <Link href="/projects" className="btn btn-primary">
          <FolderKanban size={16} />
          <span>Manage Projects</span>
        </Link>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">Select Projects to Compare (up to 4)</h2>
          </div>
          <GitCompareArrows size={18} style={{ color: 'var(--text-muted)' }} />
        </div>
        <div className="card-body">
          {projects.length === 0 ? (
            <p className="page-subtitle">No projects created yet. Create projects in /projects first.</p>
          ) : (
            <div className="gm-ai-chips">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`gm-ai-chip ${selectedIds.includes(p.id) ? 'active' : ''}`}
                  onClick={() => toggleProject(p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {compared.length > 0 && (
        <div className="card">
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  {compared.map((p) => (
                    <th key={p.id}>{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Client</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}>
                      {p.client_name || '—'}
                      {p.client_email ? (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{p.client_email}</div>
                      ) : null}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Status</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}><span className="badge badge-info">{p.status}</span></td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Priority</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}><span className="badge badge-neutral">{p.priority}</span></td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Assigned Team</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}>{p.assigned_members || '—'}</td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Timeline</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}>{fmtDate(p.start_date)} → {fmtDate(p.expected_completion_date)}</td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Tasks Completed</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}>{p.completedTasks} / {p.totalTasks}</td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Reply Pending Emails</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}><span className="badge badge-warning">{p.pendingEmails}</span></td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Completed Emails</strong></td>
                  {compared.map((p) => (
                    <td key={p.id}><span className="badge badge-success">{p.completedEmails}</span></td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SEO Monthly & GMB Report Comparison (From Gmail) */}
      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div className="card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 className="card-title">SEO Monthly &amp; GMB Report Comparison (From Gmail)</h2>
            <p className="card-subtitle">
              Fetches &quot;Monthly SEO and GMB Report&quot; emails with full body, images &amp; attachments
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Project name (optional)..."
              value={seoProjectQuery}
              onChange={(e) => setSeoProjectQuery(e.target.value)}
              style={{
                padding: '0.42rem 0.7rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '0.85rem',
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={fetchSeoMonthlyReports}
              disabled={loadingReports}
            >
              {loadingReports ? 'Fetching Reports...' : 'Fetch Monthly SEO Reports'}
            </button>
          </div>
        </div>
        <div className="card-body">
          {reportError && <p className="empty-state" style={{ color: '#ef4444' }}>{reportError}</p>}
          {seoReports.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
              {seoReports.map((rep) => (
                <div
                  key={rep.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                    background: 'var(--surface)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{rep.subject}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {rep.from} • {rep.date}
                  </div>
                  <div
                    style={{
                      fontSize: '0.84rem',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      padding: '0.6rem',
                      borderRadius: '8px',
                      background: 'var(--surface-muted)',
                      whiteSpace: 'pre-wrap',
                    }}
                    dangerouslySetInnerHTML={
                      rep.bodyHtml
                        ? { __html: rep.bodyHtml }
                        : undefined
                    }
                  >
                    {!rep.bodyHtml ? rep.bodyText || '(No body)' : null}
                  </div>
                  {rep.attachments && rep.attachments.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {rep.attachments.map((att) => (
                        <a
                          key={att.attachmentId}
                          href={`/api/gmail/messages/${encodeURIComponent(rep.id)}/attachments/${encodeURIComponent(att.attachmentId)}?filename=${encodeURIComponent(att.filename || 'attachment')}&mimeType=${encodeURIComponent(att.mimeType || 'application/octet-stream')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="badge badge-primary"
                          style={{ textDecoration: 'none' }}
                        >
                          📎 {att.filename || 'Attachment'}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            !reportError && (
              <p className="empty-state">
                Click &quot;Fetch Monthly SEO Reports&quot; to load and compare your SEO &amp; GMB report emails.
              </p>
            )
          )}
        </div>
      </div>
    </AppShell>
  );
}
