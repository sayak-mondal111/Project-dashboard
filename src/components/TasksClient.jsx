'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Loader2,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import AppShell from './AppShell';

const TASK_STATUSES = ['Pending', 'In Progress', 'On Hold', 'Completed'];
const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

function getStatusBadge(status) {
  if (status === 'Completed') return 'badge-success';
  if (status === 'In Progress') return 'badge-info';
  if (status === 'On Hold') return 'badge-warning';
  return 'badge-neutral';
}

function getPriorityBadge(priority) {
  if (priority === 'Urgent') return 'badge-danger';
  if (priority === 'High') return 'badge-warning';
  if (priority === 'Medium') return 'badge-info';
  return 'badge-neutral';
}

function fmtDate(value) {
  if (!value) return '';
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

export default function TasksClient({
  user,
  initialTasks = [],
  projects = [],
  dbConnected = false,
}) {
  const [tasks, setTasks] = useState(initialTasks);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extractingAi, setExtractingAi] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [form, setForm] = useState({
    id: null,
    projectId: projects[0]?.id ? String(projects[0].id) : '',
    projectName: '',
    title: '',
    description: '',
    assignedTo: '',
    priority: 'Medium',
    status: 'Pending',
    dueDate: '',
    notes: '',
  });

  const openCreate = () => {
    setForm({
      id: null,
      projectId: projects[0]?.id ? String(projects[0].id) : '',
      projectName: '',
      title: '',
      description: '',
      assignedTo: '',
      priority: 'Medium',
      status: 'Pending',
      dueDate: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (task) => {
    setForm({
      id: task.id,
      projectId: task.project_id ? String(task.project_id) : '',
      projectName: '',
      title: task.title || '',
      description: task.description || '',
      assignedTo: task.assigned_to || '',
      priority: task.priority || 'Medium',
      status: task.status || 'Pending',
      dueDate: fmtDate(task.due_date),
      notes: task.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/tasks', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save task');

      if (data.task) {
        setTasks((prev) =>
          isEdit ? prev.map((t) => (t.id === data.task.id ? data.task : t)) : [data.task, ...prev]
        );
      }

      setModalOpen(false);
      setFeedback({ type: 'success', text: isEdit ? 'Task updated.' : 'Task created.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (task, nextStatus) => {
    try {
      const res = await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: task.id, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      if (data.task) {
        setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task : t)));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAutoExtractFromGmail = async () => {
    setExtractingAi(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/tasks/auto-extract', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to extract tasks from Gmail');
      if (Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
      setFeedback({
        type: 'success',
        text: data.message || `Extracted ${data.createdCount || 0} tasks from Gmail.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setExtractingAi(false);
    }
  };

  const handleDelete = async (task) => {
    try {
      const res = await fetch(`/api/tasks?id=${encodeURIComponent(task.id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete task');
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const counts = useMemo(() => {
    const map = { Pending: 0, 'In Progress': 0, 'On Hold': 0, Completed: 0 };
    for (const t of tasks) {
      if (t.status in map) map[t.status] += 1;
    }
    return map;
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (!q) return true;
      return [t.title, t.description, t.project_name, t.client_name, t.assigned_to]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [tasks, searchQuery, statusFilter]);

  return (
    <AppShell
      user={user}
      gmailConnected={Boolean(user?.gmailConnected)}
      dbConnected={dbConnected}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
    >
      <div className="page-header">
        <div>
          <h1 className="page-title">Tasks &amp; Approvals</h1>
          <p className="page-subtitle">
            Track deliverables, revisions, and client approvals extracted from emails or created directly.
          </p>
        </div>

        <div className="toolbar-actions">
          <div className="gm-search-wrap" style={{ minWidth: 210 }}>
            <Search size={15} />
            <input
              type="search"
              className="gm-search-input"
              placeholder="Search task, project, assignee..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            {TASK_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            onClick={handleAutoExtractFromGmail}
            disabled={extractingAi}
            title="Scan your pending Gmail emails with Gemini AI and create tasks automatically"
          >
            {extractingAi ? <Loader2 size={15} className="spin-icon" /> : <Sparkles size={15} />}
            <span>{extractingAi ? 'Extracting...' : 'Auto-Extract from Gmail'}</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <section className="kpi-grid" style={{ marginBottom: 20 }}>
        <button
          type="button"
          className="kpi-card kpi-card-link"
          style={{ textAlign: 'left' }}
          onClick={() => setStatusFilter(statusFilter === 'Pending' ? '' : 'Pending')}
        >
          <div>
            <p className="kpi-label">Pending</p>
            <p className="kpi-value">{counts.Pending}</p>
            <span className="kpi-meta">Ready to start</span>
          </div>
          <div className="kpi-icon warning">
            <Clock size={20} />
          </div>
        </button>
        <button
          type="button"
          className="kpi-card kpi-card-link"
          style={{ textAlign: 'left' }}
          onClick={() => setStatusFilter(statusFilter === 'In Progress' ? '' : 'In Progress')}
        >
          <div>
            <p className="kpi-label">In Progress</p>
            <p className="kpi-value">{counts['In Progress']}</p>
            <span className="kpi-meta">Active work</span>
          </div>
          <div className="kpi-icon info">
            <Loader2 size={20} />
          </div>
        </button>
        <button
          type="button"
          className="kpi-card kpi-card-link"
          style={{ textAlign: 'left' }}
          onClick={() => setStatusFilter(statusFilter === 'On Hold' ? '' : 'On Hold')}
        >
          <div>
            <p className="kpi-label">On Hold / Approval</p>
            <p className="kpi-value">{counts['On Hold']}</p>
            <span className="kpi-meta">Waiting on review</span>
          </div>
          <div className="kpi-icon danger">
            <PauseCircle size={20} />
          </div>
        </button>
        <button
          type="button"
          className="kpi-card kpi-card-link"
          style={{ textAlign: 'left' }}
          onClick={() => setStatusFilter(statusFilter === 'Completed' ? '' : 'Completed')}
        >
          <div>
            <p className="kpi-label">Completed</p>
            <p className="kpi-value">{counts.Completed}</p>
            <span className="kpi-meta">Delivered tasks</span>
          </div>
          <div className="kpi-icon success">
            <CheckCircle2 size={20} />
          </div>
        </button>
      </section>

      {feedback && (
        <div className={`info-banner ${feedback.type === 'success' ? 'ok' : 'fail'}`} style={{ marginBottom: 16 }}>
          <div className="info-banner-left">
            {feedback.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setFeedback(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Task Queue ({filtered.length})</h2>
            <p className="card-subtitle">Create tasks manually or 1-click from any Gmail message</p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Project / Client</th>
                <th>Assigned To</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Due Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr className="empty-state-row">
                  <td colSpan={7}>
                    <CheckSquare size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
                    <div>No tasks found. Click &ldquo;New Task&rdquo; or create one directly from an email!</div>
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.title}</strong>
                      {t.description ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {t.description}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <strong>{t.project_name}</strong>
                      {t.client_name ? (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {t.client_name}
                        </div>
                      ) : null}
                    </td>
                    <td>{t.assigned_to || '—'}</td>
                    <td>
                      <span className={`badge ${getPriorityBadge(t.priority)}`}>{t.priority}</span>
                    </td>
                    <td>
                      <select
                        className={`badge ${getStatusBadge(t.status)}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                        value={t.status}
                        onChange={(e) => handleStatusChange(t, e.target.value)}
                      >
                        {TASK_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{fmtDate(t.due_date) || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openEdit(t)}
                        style={{ marginRight: 6 }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleDelete(t)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="gm-modal-backdrop" onClick={() => !saving && setModalOpen(false)}>
          <form
            className="gm-modal"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSave}
          >
            <div className="gm-modal-head">
              <h3>{form.id ? 'Edit Task' : 'Create Task'}</h3>
              <button type="button" className="gm-icon-circle" onClick={() => setModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="gm-modal-fields" style={{ marginTop: 10 }}>
              <label className="gm-modal-label">
                <span>Task Title *</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  autoFocus
                  required
                />
              </label>

              {projects.length > 0 ? (
                <label className="gm-modal-label">
                  <span>Project *</span>
                  <select
                    className="gm-modal-input"
                    value={form.projectId}
                    onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
                    required={!form.projectName}
                  >
                    <option value="">Select project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="gm-modal-label">
                  <span>New Project Name *</span>
                  <input
                    type="text"
                    className="gm-modal-input"
                    placeholder="Enter project name..."
                    value={form.projectName}
                    onChange={(e) => setForm((f) => ({ ...f, projectName: e.target.value }))}
                    required
                  />
                </label>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Assigned To</span>
                  <input
                    type="text"
                    className="gm-modal-input"
                    placeholder="e.g. Prachi, Riya"
                    value={form.assignedTo}
                    onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
                  />
                </label>
                <label className="gm-modal-label">
                  <span>Due Date</span>
                  <input
                    type="date"
                    className="gm-modal-input"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Priority</span>
                  <select
                    className="gm-modal-input"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  >
                    {TASK_PRIORITIES.map((pr) => (
                      <option key={pr} value={pr}>
                        {pr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="gm-modal-label">
                  <span>Status</span>
                  <select
                    className="gm-modal-input"
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  >
                    {TASK_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="gm-modal-label">
                <span>Description</span>
                <textarea
                  className="gm-reply-textarea"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </label>
            </div>
            <div className="gm-modal-actions">
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving || !form.title.trim()}>
                {saving ? 'Saving...' : form.id ? 'Update Task' : 'Create Task'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
