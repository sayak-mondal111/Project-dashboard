'use client';

import { Download, Printer } from 'lucide-react';
import AppShell from './AppShell';

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsClient({
  user,
  projects = [],
  clients = [],
  tasks = [],
  workItems = [],
  dbConnected = false,
}) {
  const pendingEmails = workItems.filter(
    (w) => w.work_status === 'pending' || w.work_status === 'in_progress'
  );
  const completedEmails = workItems.filter((w) => w.work_status === 'completed');

  const exportProjectsCsv = () => {
    downloadCsv(
      'projecthub-projects.csv',
      ['ID', 'Project Name', 'Client Name', 'Client Email', 'Client Phone', 'Status', 'Priority', 'Due Date', 'Assigned'],
      projects.map((p) => [
        p.id,
        p.name,
        p.client_name || '',
        p.client_email || '',
        p.client_phone || '',
        p.status,
        p.priority,
        p.expected_completion_date || '',
        p.assigned_members || '',
      ])
    );
  };

  const exportTasksCsv = () => {
    downloadCsv(
      'projecthub-tasks.csv',
      ['ID', 'Title', 'Project', 'Client', 'Assigned To', 'Priority', 'Status', 'Due Date'],
      tasks.map((t) => [
        t.id,
        t.title,
        t.project_name || '',
        t.client_name || '',
        t.assigned_to || '',
        t.priority,
        t.status,
        t.due_date || '',
      ])
    );
  };

  const exportEmailWorkCsv = () => {
    downloadCsv(
      'projecthub-email-work-queue.csv',
      ['Gmail ID', 'Sender', 'Sender Email', 'Subject', 'Project Label', 'Work Status', 'Coordinator Note', 'Updated At'],
      workItems
        .filter((w) => w.work_status !== 'ignored')
        .map((w) => [
          w.gmail_message_id,
          w.sender_name || '',
          w.sender_email || '',
          w.subject || '',
          w.project_label || '',
          w.work_status,
          w.note || '',
          w.updated_at || '',
        ])
    );
  };

  return (
    <AppShell
      user={user}
      gmailConnected={Boolean(user?.gmailConnected)}
      dbConnected={dbConnected}
    >
      <div className="page-header">
        <div>
          <h1 className="page-title">Reports &amp; Export</h1>
          <p className="page-subtitle">
            Download coordinator CSV reports or print a clean PDF status summary.
          </p>
        </div>

        <div className="toolbar-actions">
          <button type="button" className="btn" onClick={exportProjectsCsv}>
            <Download size={15} />
            <span>Projects CSV</span>
          </button>
          <button type="button" className="btn" onClick={exportTasksCsv}>
            <Download size={15} />
            <span>Tasks CSV</span>
          </button>
          <button type="button" className="btn" onClick={exportEmailWorkCsv}>
            <Download size={15} />
            <span>Email Queue CSV</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={15} />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      <section className="kpi-grid" style={{ marginBottom: 24 }}>
        <div className="kpi-card">
          <div>
            <p className="kpi-label">Total Projects</p>
            <p className="kpi-value">{projects.length}</p>
            <span className="kpi-meta">{clients.length} linked clients</span>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <p className="kpi-label">Total Tasks</p>
            <p className="kpi-value">{tasks.length}</p>
            <span className="kpi-meta">
              {tasks.filter((t) => t.status === 'Completed').length} completed
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <p className="kpi-label">Reply Pending Emails</p>
            <p className="kpi-value">{pendingEmails.length}</p>
            <span className="kpi-meta">Awaiting coordinator action</span>
          </div>
        </div>
        <div className="kpi-card">
          <div>
            <p className="kpi-label">Completed Emails</p>
            <p className="kpi-value">{completedEmails.length}</p>
            <span className="kpi-meta">Replied or resolved</span>
          </div>
        </div>
      </section>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Coordinator Status Summary</h2>
            <p className="card-subtitle">Projects, Clients, and Tasks overview</p>
          </div>
        </div>
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Client</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Tasks Done</th>
              </tr>
            </thead>
            <tbody>
              {projects.length === 0 ? (
                <tr className="empty-state-row">
                  <td colSpan={5}>No projects available to report yet.</td>
                </tr>
              ) : (
                projects.map((p) => {
                  const pTasks = tasks.filter((t) => Number(t.project_id) === Number(p.id));
                  const done = pTasks.filter((t) => t.status === 'Completed').length;
                  return (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.client_name || '—'}</td>
                      <td><span className="badge badge-info">{p.status}</span></td>
                      <td><span className="badge badge-neutral">{p.priority}</span></td>
                      <td>{done} / {pTasks.length}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
