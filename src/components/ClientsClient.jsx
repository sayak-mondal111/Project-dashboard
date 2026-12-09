'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Code2,
  Copy,
  FolderKanban,
  Globe,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import AppShell from './AppShell';

const EMPTY_FORM = {
  id: null,
  clientName: '',
  companyName: '',
  email: '',
  secondaryEmails: '',
  phone: '',
  notes: '',
};

const FILTER_TABS = [
  { id: 'all', label: 'All Clients', icon: Users },
  { id: 'active', label: 'Active Clients', icon: CheckCircle2 },
  { id: 'seo', label: 'SEO Clients', icon: Globe },
  { id: 'dev', label: 'Development Clients', icon: Code2 },
];

function getClientEmails(client) {
  const list = [];
  if (client.email) list.push(client.email);
  if (client.secondary_emails) {
    for (const extra of String(client.secondary_emails).split(/[,;\s]+/)) {
      const clean = extra.trim();
      if (clean && !list.includes(clean)) list.push(clean);
    }
  }
  return list;
}

export default function ClientsClient({
  user,
  initialClients = [],
  dbConnected = false,
}) {
  const [clients, setClients] = useState(initialClients);
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (client) => {
    setForm({
      id: client.id,
      clientName: client.client_name || '',
      companyName: client.company_name || '',
      email: client.email || '',
      secondaryEmails: client.secondary_emails || '',
      phone: client.phone || '',
      notes: client.notes || '',
    });
    setModalOpen(true);
  };

  const handleCopy = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setFeedback({ type: 'success', text: `Copied ${label}: ${text}` });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.clientName.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/clients', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save client');

      if (data.client) {
        setClients((prev) =>
          isEdit
            ? prev.map((c) => (c.id === data.client.id ? { ...c, ...data.client } : c))
            : [...prev, data.client].sort((a, b) => a.client_name.localeCompare(b.client_name))
        );
        if (selectedClient?.id === data.client.id) {
          setSelectedClient((prev) => ({ ...prev, ...data.client }));
        }
      }

      setModalOpen(false);
      setForm(EMPTY_FORM);
      setFeedback({
        type: 'success',
        text: isEdit ? 'Client updated.' : 'Client added to directory.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (client) => {
    try {
      const res = await fetch(`/api/clients?id=${encodeURIComponent(client.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete client');
      setClients((prev) => prev.filter((c) => c.id !== client.id));
      if (selectedClient?.id === client.id) setSelectedClient(null);
      setFeedback({ type: 'success', text: `Removed client "${client.client_name}".` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const tabCounts = useMemo(() => {
    return {
      all: clients.length,
      active: clients.filter((c) => Number(c.active_project_count || 0) > 0).length,
      seo: clients.filter((c) => Number(c.seo_project_count || 0) > 0).length,
      dev: clients.filter((c) => Number(c.dev_project_count || 0) > 0).length,
    };
  }, [clients]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (activeTab === 'active' && Number(c.active_project_count || 0) === 0) return false;
      if (activeTab === 'seo' && Number(c.seo_project_count || 0) === 0) return false;
      if (activeTab === 'dev' && Number(c.dev_project_count || 0) === 0) return false;
      if (!q) return true;
      return [c.client_name, c.company_name, c.email, c.secondary_emails, c.phone, c.notes]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [clients, activeTab, searchQuery]);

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
          <h1 className="page-title">Clients Directory</h1>
          <p className="page-subtitle">
            Click any client to view linked SEO/Development projects, pending emails, and contact details.
          </p>
        </div>

        <div className="toolbar-actions">
          <div className="gm-search-wrap" style={{ minWidth: 230 }}>
            <Search size={15} />
            <input
              type="search"
              className="gm-search-input"
              placeholder="Search name, company, email, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            <span>New Client</span>
          </button>
        </div>
      </div>

      {/* Smart Filter Tabs */}
      <div style={{ marginBottom: 16 }}>
        <div className="gm-folder-tabs" role="tablist" aria-label="Client filters">
          {FILTER_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`gm-folder-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
                <span className="gm-tab-count">{tabCounts[tab.id]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`info-banner ${feedback.type === 'success' ? 'ok' : 'fail'}`}
          style={{ marginBottom: 16 }}
        >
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
            <h2 className="card-title">Clients ({filtered.length})</h2>
            <p className="card-subtitle">
              Click a row to open Client 360° details (projects, pending emails &amp; notes)
            </p>
          </div>
          <Link href="/projects" className="btn btn-sm">
            <FolderKanban size={14} />
            <span>View Projects</span>
          </Link>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Client / Contact</th>
                <th>Company</th>
                <th>Email IDs</th>
                <th>Phone</th>
                <th>Projects</th>
                <th>Reply Pending</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr className="empty-state-row">
                  <td colSpan={7}>
                    <Building2 size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
                    <div>No clients found for this filter.</div>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const emails = getClientEmails(c);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedClient(c)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <strong>{c.client_name}</strong>
                        {c.notes ? (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {c.notes}
                          </div>
                        ) : null}
                      </td>
                      <td>{c.company_name || '—'}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {emails.length === 0 ? (
                          '—'
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {emails.map((em) => (
                              <a
                                key={em}
                                href={`mailto:${em}`}
                                style={{ color: 'var(--accent)', fontWeight: 500, fontSize: '0.84rem' }}
                              >
                                {em}
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {c.phone ? (
                          <a href={`tel:${c.phone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Phone size={13} style={{ color: 'var(--text-muted)' }} />
                            {c.phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span className="badge badge-info">
                          {Number(c.active_project_count || 0)} active / {Number(c.project_count || 0)} total
                        </span>
                      </td>
                      <td>
                        {Number(c.pending_email_count || 0) > 0 ? (
                          <span className="badge badge-warning">{c.pending_email_count} pending</span>
                        ) : (
                          <span className="badge badge-neutral">0</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openEdit(c)}
                          title="Edit client"
                          style={{ marginRight: 6 }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleDelete(c)}
                          title="Delete client"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Client 360° Details Drawer */}
      {selectedClient && (
        <div className="gm-modal-backdrop" onClick={() => setSelectedClient(null)}>
          <div
            className="gm-modal"
            style={{ maxWidth: 620, width: '94vw', maxHeight: '88vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gm-modal-head">
              <div>
                <h3 style={{ margin: 0 }}>{selectedClient.client_name}</h3>
                {selectedClient.company_name ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {selectedClient.company_name}
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const target = selectedClient;
                    setSelectedClient(null);
                    openEdit(target);
                  }}
                >
                  <Pencil size={13} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className="gm-icon-circle"
                  onClick={() => setSelectedClient(null)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Contact Info */}
            <div style={{ marginTop: 14, padding: 12, borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-color)', display: 'grid', gap: 8 }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Contact Details
              </div>
              {getClientEmails(selectedClient).map((em) => (
                <div key={em} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <a href={`mailto:${em}`} style={{ color: 'var(--accent)', fontWeight: 500 }}>
                    {em}
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleCopy(em, 'Email')}
                  >
                    <Copy size={12} />
                  </button>
                </div>
              ))}
              {selectedClient.phone ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <a href={`tel:${selectedClient.phone}`}>{selectedClient.phone}</a>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleCopy(selectedClient.phone, 'Phone')}
                  >
                    <Copy size={12} />
                  </button>
                </div>
              ) : null}
              {selectedClient.notes ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', paddingTop: 4, borderTop: '1px dashed var(--border-color)' }}>
                  <strong>Notes:</strong> {selectedClient.notes}
                </div>
              ) : null}
            </div>

            {/* Linked Projects */}
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 8 }}>
                Linked Projects ({selectedClient.projects?.length || 0})
              </div>
              {!selectedClient.projects || selectedClient.projects.length === 0 ? (
                <p className="page-subtitle">No projects linked yet.</p>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  {selectedClient.projects.map((p) => (
                    <Link
                      key={p.id}
                      href="/projects"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <strong>{p.name}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className="badge badge-neutral">
                          {p.category === 'development' ? 'Development' : 'SEO'}
                        </span>
                        <span className="badge badge-info">{p.status}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Emails */}
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 8 }}>
                Recent Tracked Emails ({selectedClient.recent_emails?.length || 0})
              </div>
              {!selectedClient.recent_emails || selectedClient.recent_emails.length === 0 ? (
                <p className="page-subtitle">No tracked emails from this client yet.</p>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  {selectedClient.recent_emails.map((em) => (
                    <Link
                      key={em.gmail_message_id}
                      href={`/emails?open=${encodeURIComponent(em.gmail_message_id)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <span style={{ fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {em.subject || '(No Subject)'}
                      </span>
                      <span className={`badge ${em.work_status === 'completed' ? 'badge-success' : 'badge-warning'}`}>
                        {em.work_status === 'completed' ? 'Completed' : 'Pending'}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="gm-modal-backdrop" onClick={() => !saving && setModalOpen(false)}>
          <form
            className="gm-modal"
            style={{ maxWidth: 480 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSave}
          >
            <div className="gm-modal-head">
              <h3>{form.id ? 'Edit Client' : 'Add New Client'}</h3>
              <button type="button" className="gm-icon-circle" onClick={() => setModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <p className="gm-modal-sub">
              Store primary and secondary email IDs for automatic project matching.
            </p>
            <div className="gm-modal-fields">
              <label className="gm-modal-label">
                <span>Client Name *</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  value={form.clientName}
                  onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))}
                  autoFocus
                  required
                />
              </label>
              <label className="gm-modal-label">
                <span>Company Name</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  value={form.companyName}
                  onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Primary Email ID</span>
                  <input
                    type="email"
                    className="gm-modal-input"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </label>
                <label className="gm-modal-label">
                  <span>Phone Number</span>
                  <input
                    type="tel"
                    className="gm-modal-input"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  />
                </label>
              </div>
              <label className="gm-modal-label">
                <span>Secondary Emails (comma separated)</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  placeholder="e.g. billing@client.com, team@client.com"
                  value={form.secondaryEmails}
                  onChange={(e) => setForm((f) => ({ ...f, secondaryEmails: e.target.value }))}
                />
              </label>
              <label className="gm-modal-label">
                <span>Notes / Links</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  placeholder="Website URL, Drive link, reporting date..."
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
            </div>
            <div className="gm-modal-actions">
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving || !form.clientName.trim()}>
                {saving ? 'Saving...' : form.id ? 'Update Client' : 'Save Client'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
