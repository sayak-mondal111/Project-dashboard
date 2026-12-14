'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Hourglass,
  Mail,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import AppShell from './AppShell';
import DashboardCharts from './DashboardCharts';

const ALL_PROJECT_STATUSES = [
  'Not Started',
  'In Progress',
  'On Hold',
  'Pending Client Approval',
  'Completed',
  'Cancelled',
];

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getHealthBadge(health) {
  if (health === 'Healthy / On Track' || health === 'Completed') return 'badge-success';
  if (health === 'At Risk') return 'badge-warning';
  if (health === 'Critical') return 'badge-danger';
  return 'badge-neutral';
}

function getPriorityBadge(priority) {
  if (priority === 'High' || priority === 'Urgent' || priority === 'Critical') return 'badge-danger';
  if (priority === 'Medium') return 'badge-warning';
  return 'badge-neutral';
}

export default function DashboardClient({ initialData }) {
  const [data, setData] = useState(initialData);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('All');
  const [projectId, setProjectId] = useState('');
  const [clientId, setClientId] = useState('');
  const [member, setMember] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [summaryFilter, setSummaryFilter] = useState('All');
  const [activeTab, setActiveTab] = useState('overview');
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());
  const [reminderPopupOpen, setReminderPopupOpen] = useState(() =>
    Boolean(
      (initialData?.reminders && initialData.reminders.length > 0) ||
        (initialData?.pmActionCenter && initialData.pmActionCenter.length > 0)
    )
  );

  // Pop up a pending-work reminder every 30 minutes
  useEffect(() => {
    const intervalMs = 30 * 60 * 1000;
    const popupTimer = setInterval(() => {
      if ((data.reminders && data.reminders.length > 0) || (data.pmActionCenter && data.pmActionCenter.length > 0)) {
        setReminderPopupOpen(true);
      }
    }, intervalMs);
    return () => clearInterval(popupTimer);
  }, [data.reminders, data.pmActionCenter]);

  // Auto-refresh dashboard every 60 seconds so data stays live without manual clicks
  useEffect(() => {
    const timer = setInterval(() => {
      applyFilters();
    }, 60000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, status, projectId, clientId, member, q]);

  async function applyFilters(overrides = {}) {
    const next = {
      from: overrides.from ?? from,
      to: overrides.to ?? to,
      status: overrides.status ?? status,
      projectId: overrides.projectId ?? projectId,
      clientId: overrides.clientId ?? clientId,
      member: overrides.member ?? member,
      q: overrides.q ?? q,
    };

    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (next.from) params.set('from', next.from);
      if (next.to) params.set('to', next.to);
      if (next.status && next.status !== 'All') params.set('status', next.status);
      if (next.projectId) params.set('projectId', next.projectId);
      if (next.clientId) params.set('clientId', next.clientId);
      if (next.member) params.set('member', next.member);
      if (next.q.trim()) params.set('q', next.q.trim());

      const res = await fetch(`/api/dashboard?${params.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const payload = await res.json();
        setData(payload);
        setLastSyncedAt(new Date());
      }
    } finally {
      setLoading(false);
    }
  }

  function clearFilters() {
    setFrom('');
    setTo('');
    setStatus('All');
    setProjectId('');
    setClientId('');
    setMember('');
    setQ('');
    applyFilters({ from: '', to: '', status: 'All', projectId: '', clientId: '', member: '', q: '' });
  }

  const filteredSummaryProjects = useMemo(() => {
    const list = data.activeProjects || [];
    if (summaryFilter === 'All') return list;
    if (summaryFilter === 'At Risk') return list.filter((p) => p.health === 'At Risk' || p.health === 'Critical');
    if (summaryFilter === 'Overdue') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return list.filter((p) => p.dueDate && new Date(p.dueDate) < today && p.status !== 'Completed');
    }
    return list.filter((p) => p.status === summaryFilter);
  }, [data.activeProjects, summaryFilter]);

  const kpiCards = [
    {
      label: 'Total Active Projects',
      value: data.kpis.totalActiveProjects,
      sub: 'Ongoing & planned workspaces',
      href: '/projects',
      icon: FolderKanban,
      tone: 'accent',
    },
    {
      label: 'Overdue Tasks',
      value: data.kpis.overdueTasks,
      sub: 'Past due date & open',
      href: '/tasks',
      icon: AlertTriangle,
      tone: data.kpis.overdueTasks > 0 ? 'danger' : 'success',
    },
    {
      label: 'Pending Client Approvals',
      value: data.kpis.pendingClientApprovals,
      sub: 'Awaiting client input',
      href: '/tasks',
      icon: Hourglass,
      tone: data.kpis.pendingClientApprovals > 0 ? 'warning' : 'success',
    },
    {
      label: 'At-Risk Projects',
      value: data.kpis.atRiskProjects,
      sub: 'At Risk or Critical health',
      href: '/projects',
      icon: ShieldAlert,
      tone: data.kpis.atRiskProjects > 0 ? 'danger' : 'success',
    },
    {
      label: 'Completed Projects',
      value: data.kpis.completedProjects,
      sub: 'Delivered & closed',
      href: '/projects',
      icon: CheckCircle2,
      tone: 'success',
    },
    {
      label: 'Upcoming Deadlines',
      value: data.kpis.upcomingDeadlines,
      sub: 'Due within next 7 days',
      href: '/tasks',
      icon: CalendarClock,
      tone: 'info',
    },
  ];

  const filterOpts = data.filterOptions || { projects: [], clients: [], members: [] };

  const fieldStyle = {
    padding: '0.45rem 0.7rem',
    borderRadius: '8px',
    border: '1px solid var(--border)',
    background: 'var(--surface)',
    color: 'var(--text)',
    fontSize: '0.84rem',
    height: '36px',
  };

  return (
    <AppShell>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Project Management Decision Dashboard</h1>
          <p className="page-subtitle">
            Monitor project health, deadlines, client dependencies, team workload, and daily PM actions.{' '}
            <span style={{ color: '#16a34a', fontWeight: 600 }}>
              • Live Auto-Sync ({lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
            </span>
          </p>
        </div>
        <div className="toolbar">
          <Link href="/projects" className="btn btn-secondary">
            Manage Projects
          </Link>
          <Link href="/emails" className="btn btn-primary">
            Open Mailbox
          </Link>
        </div>
      </div>

      {data.error && (
        <div className="alert-banner alert-warning">
          <span>
            <strong>Data notice:</strong> {data.error}
          </span>
        </div>
      )}

      {/* 1-Click Saved Views */}
      <div className="toolbar" style={{ gap: '0.45rem', flexWrap: 'wrap' }} aria-label="Saved Quick Views">
        {[
          { label: 'All Projects', value: 'All' },
          { label: 'In Progress', value: 'In Progress' },
          { label: 'Waiting on Client', value: 'Pending Client Approval' },
          { label: 'On Hold', value: 'On Hold' },
          { label: 'Completed', value: 'Completed' },
        ].map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={`btn btn-sm ${status === preset.value ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setStatus(preset.value);
              applyFilters({ status: preset.value });
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Multi-Filter Toolbar */}
      <section className="card" aria-label="Dashboard Filters">
        <div className="card-body">
          <form
            className="toolbar"
            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters();
            }}
          >
            <input
              type="search"
              style={{ ...fieldStyle, minWidth: '200px', flex: '1 1 200px' }}
              placeholder="Search project, task, or member..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              style={fieldStyle}
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                applyFilters({ projectId: e.target.value });
              }}
              aria-label="Filter by Project"
            >
              <option value="">All Projects</option>
              {filterOpts.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              style={fieldStyle}
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                applyFilters({ clientId: e.target.value });
              }}
              aria-label="Filter by Client"
            >
              <option value="">All Clients</option>
              {filterOpts.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              style={fieldStyle}
              value={member}
              onChange={(e) => {
                setMember(e.target.value);
                applyFilters({ member: e.target.value });
              }}
              aria-label="Filter by Team Member"
            >
              <option value="">All Team Members</option>
              {filterOpts.members.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              style={fieldStyle}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                applyFilters({ status: e.target.value });
              }}
              aria-label="Filter by Project Status"
            >
              <option value="All">All Statuses</option>
              {ALL_PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="date"
              style={fieldStyle}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="From date"
            />
            <input
              type="date"
              style={fieldStyle}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label="To date"
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Updating...' : 'Apply'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={clearFilters} disabled={loading}>
              Clear
            </button>
          </form>
        </div>
      </section>

      {/* Compact Top Digest Bar */}
      {data.dailyDigest && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.65rem 1rem',
            borderRadius: '10px',
            borderLeft: '4px solid var(--accent)',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            fontSize: '0.86rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span>
              <strong>Daily Brief:</strong> {data.dailyDigest}
            </span>
          </div>
          {data.pmActionCenter?.[0] && (
            <Link href={data.pmActionCenter[0].href} className="btn btn-primary btn-sm">
              Top Action →
            </Link>
          )}
        </div>
      )}

      {/* 6 KPI Cards */}
      <section
        className="kpi-grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}
        aria-label="Key Performance Indicators"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const toneColors = {
            accent: { bg: 'rgba(37, 99, 235, 0.12)', fg: '#2563eb' },
            danger: { bg: 'rgba(239, 68, 68, 0.12)', fg: '#ef4444' },
            warning: { bg: 'rgba(245, 158, 11, 0.12)', fg: '#d97706' },
            success: { bg: 'rgba(22, 163, 74, 0.12)', fg: '#16a34a' },
            info: { bg: 'rgba(8, 145, 178, 0.12)', fg: '#0891b2' },
          }[card.tone] || { bg: 'rgba(37, 99, 235, 0.12)', fg: '#2563eb' };

          return (
            <Link key={card.label} href={card.href} className="kpi-card">
              <div>
                <div className="kpi-label">{card.label}</div>
                <div className="kpi-value">{card.value}</div>
                <div className="kpi-sub">{card.sub}</div>
              </div>
              <div
                className="kpi-icon"
                style={{
                  background: toneColors.bg,
                  color: toneColors.fg,
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={20} />
              </div>
            </Link>
          );
        })}
      </section>

      {/* Clean Section Tabs for Zero-Clutter Navigation */}
      <div className="toolbar" style={{ gap: '0.5rem', flexWrap: 'wrap' }} role="tablist" aria-label="Dashboard Sections">
        {[
          { id: 'overview', label: 'Overview & Charts' },
          { id: 'actions', label: `Action Center & Reminders (${(data.reminders?.length || 0) + (data.pmActionCenter?.length || 0)})` },
          { id: 'milestones', label: `Milestones & Blockers (${data.blockerAnalysis?.items?.length || 0})` },
          { id: 'clients', label: `Client & Email Hub (${data.recentEmails?.length || 0})` },
          { id: 'pm_suite', label: 'PM Suite (Timeline, Risks, MOM & Budget)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <>
          {/* 4 Replacement Analytics Charts */}
          <DashboardCharts
            chartData={data.chartData}
            onSelectStatus={(selected) => {
              setStatus(selected);
              applyFilters({ status: selected });
            }}
          />

          {/* Project-Related Emails (shown below charts when a project is selected) */}
          {projectId && (
            <section className="card" aria-label="Selected Project Emails">
              <div className="card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Mail size={17} />
                  <div>
                    <h2 className="card-title">Project-Related Emails</h2>
                    <p className="card-subtitle">All synced emails mapped to the selected project</p>
                  </div>
                </div>
                <Link href="/emails" className="btn btn-secondary btn-sm">
                  Open Mailbox
                </Link>
              </div>
              <div className="card-body table-wrap">
                {data.recentEmails && data.recentEmails.length > 0 ? (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Sender</th>
                        <th>Subject</th>
                        <th>Status</th>
                        <th>Action</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentEmails.map((em) => (
                        <tr key={em.id}>
                          <td>{em.sender}</td>
                          <td>
                            <Link href={`/emails?open=${encodeURIComponent(em.id)}`} style={{ color: 'var(--accent)', fontWeight: 500 }}>
                              {em.subject}
                            </Link>
                          </td>
                          <td>
                            <span className="badge badge-neutral">{em.status}</span>
                          </td>
                          <td>
                            <span className={`badge ${em.requiredAction === 'Done' ? 'badge-success' : 'badge-warning'}`}>
                              {em.requiredAction}
                            </span>
                          </td>
                          <td>{formatDate(em.date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="empty-state">No emails found for this project yet.</p>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {activeTab === 'actions' && (
        <>

      {/* Today's PM Action Center */}
      <section className="card" aria-label="Today's PM Action Center">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={18} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="card-title">Today&apos;s PM Action Center</h2>
              <p className="card-subtitle">Prioritized, deduplicated actions requiring your attention today</p>
            </div>
          </div>
          <span className="badge badge-primary">{data.pmActionCenter?.length || 0} Actions</span>
        </div>
        <div className="card-body table-wrap">
          {data.pmActionCenter && data.pmActionCenter.length > 0 ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Action Title</th>
                  <th>Related Project</th>
                  <th>Responsible</th>
                  <th>Priority</th>
                  <th>Due Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.pmActionCenter.map((action) => (
                  <tr key={action.id}>
                    <td>
                      <Link href={action.href} style={{ fontWeight: 600, color: 'var(--accent)' }}>
                        {action.title}
                      </Link>
                    </td>
                    <td>{action.project}</td>
                    <td>{action.responsible}</td>
                    <td>
                      <span className={`badge ${getPriorityBadge(action.priority)}`}>{action.priority}</span>
                    </td>
                    <td>{formatDate(action.dueDate)}</td>
                    <td>
                      <span className="badge badge-neutral">{action.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty-state">No urgent PM actions detected for the current filters.</p>
          )}
        </div>
      </section>

      {/* Pending Client Approvals Detail + Deadline Task List */}
      <section className="tables-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Pending Client Approvals</h2>
              <p className="card-subtitle">Sorted by longest waiting duration</p>
            </div>
            <Link href="/tasks" className="btn btn-secondary btn-sm">
              View Tasks
            </Link>
          </div>
          <div className="card-body table-wrap">
            {data.pendingApprovalList && data.pendingApprovalList.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Project</th>
                    <th>Pending Item</th>
                    <th>Days</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pendingApprovalList.slice(0, 8).map((item) => (
                    <tr key={item.id}>
                      <td>{item.clientName}</td>
                      <td>{item.projectName}</td>
                      <td>
                        <Link href={item.href} style={{ color: 'var(--accent)', fontWeight: 500 }}>
                          {item.pendingItem}
                        </Link>
                      </td>
                      <td>
                        <span className={`badge ${item.daysPending >= 5 ? 'badge-danger' : 'badge-warning'}`}>
                          {item.daysPending}d
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>{item.status}</span>
                          {item.daysPending >= 3 && (
                            <Link href={item.href} className="badge badge-primary" style={{ textDecoration: 'none' }}>
                              Follow Up →
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-state">No pending client approvals.</p>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Upcoming &amp; Overdue Tasks</h2>
              <p className="card-subtitle">Click any task to manage in Tasks &amp; Approvals</p>
            </div>
            <Link href="/tasks" className="btn btn-secondary btn-sm">
              All Tasks
            </Link>
          </div>
          <div className="card-body table-wrap">
            {data.deadlineTaskList && data.deadlineTaskList.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Project</th>
                    <th>Assignee</th>
                    <th>Due Date</th>
                    <th>Bucket</th>
                  </tr>
                </thead>
                <tbody>
                  {data.deadlineTaskList.slice(0, 8).map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Link href="/tasks" style={{ color: 'var(--accent)', fontWeight: 500 }}>
                          {t.title}
                        </Link>
                      </td>
                      <td>{t.projectName}</td>
                      <td>{t.assignedTo}</td>
                      <td>{formatDate(t.dueDate)}</td>
                      <td>
                        <span className={`badge ${t.bucket === 'Overdue' ? 'badge-danger' : 'badge-neutral'}`}>
                          {t.bucket}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-state">No open tasks with deadlines.</p>
            )}
          </div>
        </div>
      </section>
        </>
      )}

      {activeTab === 'milestones' && (
        <>
      {/* Milestone Tracking & Blocker Analysis */}
      <section className="tables-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Project Progress &amp; Milestone Tracking</h2>
              <p className="card-subtitle">Completion % from project milestones &amp; tasks</p>
            </div>
          </div>
          <div className="card-body">
            {data.milestoneTracking && data.milestoneTracking.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {data.milestoneTracking.map((m) => (
                  <div key={m.projectId} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                      <strong>{m.projectName}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {m.progressPct}% {m.expectedCompletionDate ? `• Due ${formatDate(m.expectedCompletionDate)}` : ''}
                      </span>
                    </div>
                    <div
                      style={{
                        height: '8px',
                        borderRadius: '999px',
                        background: 'var(--surface-muted)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${m.progressPct}%`,
                          height: '100%',
                          background: m.progressPct >= 75 ? '#16a34a' : m.progressPct >= 40 ? '#2563eb' : '#f59e0b',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Next: {m.pendingMilestones.slice(0, 3).join(' → ') || 'All milestones completed'}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-state">No active projects for milestone tracking.</p>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Project Bottleneck &amp; Blocker Analysis</h2>
              <p className="card-subtitle">Active blockers grouped by root cause</p>
            </div>
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.9rem' }}>
              {(data.blockerAnalysis?.categories || []).map((c) => (
                <span key={c.category} className={`badge ${c.count > 0 ? 'badge-warning' : 'badge-neutral'}`}>
                  {c.category}: {c.count}
                </span>
              ))}
            </div>
            {data.blockerAnalysis?.items && data.blockerAnalysis.items.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Blocker</th>
                    <th>Owner</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {data.blockerAnalysis.items.map((b) => (
                    <tr key={b.id}>
                      <td>{b.projectName}</td>
                      <td>{b.title}</td>
                      <td>{b.responsiblePerson}</td>
                      <td>
                        <span className="badge badge-danger">{b.daysPending}d</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-state">No open blockers recorded in `project_blockers`.</p>
            )}
          </div>
        </div>
      </section>
        </>
      )}

      {activeTab === 'clients' && (
        <>
      {/* Client Communication Performance & Recent Emails Requiring Action */}
      <section className="tables-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Client Communication Performance</h2>
              <p className="card-subtitle">Inbound/outbound volume &amp; pending client replies</p>
            </div>
            <Link href="/clients" className="btn btn-secondary btn-sm">
              Clients
            </Link>
          </div>
          <div className="card-body table-wrap">
            {data.clientCommunication && data.clientCommunication.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>In</th>
                    <th>Out</th>
                    <th>Pending</th>
                    <th>Last Contact</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clientCommunication.map((c) => (
                    <tr key={c.clientId}>
                      <td>{c.clientName}</td>
                      <td>{c.incoming}</td>
                      <td>{c.outgoing}</td>
                      <td>
                        <span className={`badge ${c.pendingReplies > 0 ? 'badge-warning' : 'badge-neutral'}`}>
                          {c.pendingReplies}
                        </span>
                      </td>
                      <td>{formatDate(c.lastCommunicationDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-state">No synced client email communication yet.</p>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Mail size={17} />
              <div>
                <h2 className="card-title">Recent Emails Requiring Action</h2>
                <p className="card-subtitle">Mapped to projects &amp; pending replies</p>
              </div>
            </div>
            <Link href="/emails" className="btn btn-secondary btn-sm">
              View All
            </Link>
          </div>
          <div className="card-body table-wrap">
            {data.recentEmails && data.recentEmails.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sender</th>
                    <th>Subject</th>
                    <th>Project</th>
                    <th>Action</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentEmails.map((em) => (
                    <tr key={em.id}>
                      <td>{em.sender}</td>
                      <td>
                        <Link href={`/emails?open=${encodeURIComponent(em.id)}`} style={{ color: 'var(--accent)' }}>
                          {em.subject}
                        </Link>
                      </td>
                      <td>{em.project}</td>
                      <td>
                        <span className="badge badge-warning">{em.requiredAction}</span>
                      </td>
                      <td>{formatDate(em.date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-state">No emails currently requiring action.</p>
            )}
          </div>
        </div>
      </section>
        </>
      )}

      {activeTab === 'pm_suite' && (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }} aria-label="PM Suite Modules">
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Project Monitoring &amp; Timeline</h2>
                <p className="card-subtitle">Health, Progress, Gantt Timeline, Milestones &amp; Delivery</p>
              </div>
              <Link href="/projects" className="btn btn-secondary btn-sm">Open Projects</Link>
            </div>
            <div className="card-body">
              {data.milestoneTracking && data.milestoneTracking.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {data.milestoneTracking.slice(0, 5).map((m) => (
                    <div key={m.projectId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}>
                      <span>{m.projectName}</span>
                      <span className="badge badge-primary">{m.progressPct}% • {m.expectedCompletionDate ? formatDate(m.expectedCompletionDate) : 'No due date'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-state">No active project timelines.</p>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Risk, Escalations &amp; Change Requests</h2>
                <p className="card-subtitle">Risk Register, Blockers, Escalations &amp; Client Change Requests</p>
              </div>
              <Link href="/tasks" className="btn btn-secondary btn-sm">Manage</Link>
            </div>
            <div className="card-body">
              <p className="empty-state">
                {data.blockerAnalysis?.items?.length || 0} active blockers • {data.kpis.atRiskProjects} escalated/at-risk projects.
              </p>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Planning, Meetings &amp; Decision Log</h2>
                <p className="card-subtitle">Project Calendar, Meeting &amp; MOM, Decision Log</p>
              </div>
              <Link href="/tasks" className="btn btn-secondary btn-sm">Calendar</Link>
            </div>
            <div className="card-body">
              <p className="empty-state">
                {data.kpis.upcomingDeadlines} upcoming deadlines in the next 7 days.
              </p>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Resources, Budget &amp; Reports</h2>
                <p className="card-subtitle">Team Performance, Budget &amp; Cost, Project Documents &amp; Exports</p>
              </div>
              <Link href="/reports" className="btn btn-secondary btn-sm">Reports</Link>
            </div>
            <div className="card-body">
              <p className="empty-state">
                {data.chartData?.teamWorkload?.labels?.length || 0} active team members tracked • Export CSV/PDF from Reports.
              </p>
            </div>
          </div>
        </section>
      )}

    </div>

    {reminderPopupOpen && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="30-Minute Pending Work Reminder"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(2, 6, 23, 0.65)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div className="card" style={{ maxWidth: '540px', width: '100%', maxHeight: '80vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={18} style={{ color: '#f59e0b' }} />
              <div>
                <h2 className="card-title">Pending Work Reminder</h2>
                <p className="card-subtitle">30-minute check-in for your open tasks &amp; client replies</p>
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setReminderPopupOpen(false)}>
              Dismiss
            </button>
          </div>
          <div className="card-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {(data.reminders && data.reminders.length > 0 ? data.reminders : data.pmActionCenter || []).slice(0, 10).map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setReminderPopupOpen(false)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{item.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {item.project} {item.from ? `• ${item.from}` : ''}
                  </div>
                </div>
                <span className="badge badge-warning">{item.ageLabel || item.status}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    )}
    </AppShell>
  );
}
