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
    </AppShell>
  );
}
