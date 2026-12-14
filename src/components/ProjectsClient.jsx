'use client';

import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  FolderKanban,
  Globe,
  Mail,
  PauseCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import AppShell from './AppShell';

const ALL_STATUSES = [
  'Not Started',
  'In Progress',
  'On Hold',
  'Pending Client Approval',
  'Completed',
  'Cancelled',
];

const ALL_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

function getStatusBadgeClass(status) {
  if (status === 'Completed') return 'badge-success';
  if (status === 'In Progress') return 'badge-info';
  if (status === 'Pending Client Approval' || status === 'On Hold') return 'badge-warning';
  if (status === 'Cancelled') return 'badge-danger';
  return 'badge-neutral';
}

function getPriorityBadgeClass(priority) {
  if (priority === 'Urgent') return 'badge-danger';
  if (priority === 'High') return 'badge-warning';
  if (priority === 'Medium') return 'badge-info';
  return 'badge-neutral';
}

function formatDateInput(value) {
  if (!value) return '';
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

function getProjectEmailsList(proj) {
  const list = [];
  if (proj.client_email) list.push(proj.client_email);
  if (proj.client_secondary_emails) {
    for (const extra of String(proj.client_secondary_emails).split(/[,;\s]+/)) {
      const clean = extra.trim();
      if (clean && !list.includes(clean)) list.push(clean);
    }
  }
  return list;
}

function isSeoStopped(status) {
  return status === 'On Hold' || status === 'Cancelled' || status === 'Completed';
}

export default function ProjectsClient({
  user,
  initialProjects = [],
  dbConnected = false,
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [activeTab, setActiveTab] = useState('seo'); // 'seo' | 'development'
  const [subTab, setSubTab] = useState('all'); // 'all' | 'ongoing' | 'completed' | 'stop' | 'handover'
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [sheetUrl, setSheetUrl] = useState('');
  const [fetchingSheet, setFetchingSheet] = useState(false);
  const [syncingLabels, setSyncingLabels] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [form, setForm] = useState({
    id: null,
    name: '',
    category: 'seo',
    clientName: '',
    clientEmails: [''],
    clientPhone: '',
    status: 'In Progress',
    priority: 'Medium',
    startDate: '',
    expectedCompletionDate: '',
    assignedMembers: '',
    description: '',
  });

  const handleSyncGmailLabels = async () => {
    setSyncingLabels(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/gmail/labels/sync', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync Gmail labels');
      if (Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
      setFeedback({
        type: 'success',
        text: `Synced ${data.totalGmailLabels || 0} Gmail labels (${data.addedCount || 0} new added).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSyncingLabels(false);
    }
  };

  const openCreateModal = () => {
    setForm({
      id: null,
      name: '',
      category: activeTab,
      clientName: '',
      clientEmails: [''],
      clientPhone: '',
      status: 'In Progress',
      priority: 'Medium',
      startDate: '',
      expectedCompletionDate: '',
      assignedMembers: '',
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (proj) => {
    const existingEmails = getProjectEmailsList(proj);
    setForm({
      id: proj.id,
      name: proj.name || '',
      category: proj.category === 'development' ? 'development' : 'seo',
      clientName: proj.client_name || '',
      clientEmails: existingEmails.length > 0 ? existingEmails : [''],
      clientPhone: proj.client_phone || '',
      status: proj.status || 'In Progress',
      priority: proj.priority || 'Medium',
      startDate: formatDateInput(proj.start_date),
      expectedCompletionDate: formatDateInput(proj.expected_completion_date),
      assignedMembers: proj.assigned_members || '',
      description: proj.description || '',
    });
    setModalOpen(true);
  };

  const handleSaveProject = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/projects', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save project');
      }

      if (data.project) {
        setProjects((prev) => {
          if (isEdit) {
            return prev.map((p) => (p.id === data.project.id ? data.project : p));
          }
          return [data.project, ...prev];
        });
      }

      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: isEdit
          ? `Project "${data.project?.name || form.name}" updated.`
          : `Project "${data.project?.name || form.name}" saved.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPatch = async (proj, patch) => {
    try {
      const res = await fetch('/api/projects', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: proj.id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update project');
      }
      if (data.project) {
        setProjects((prev) => prev.map((p) => (p.id === proj.id ? data.project : p)));
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleArchiveProject = async (proj) => {
    try {
      const res = await fetch(`/api/projects?id=${encodeURIComponent(proj.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete project');
      }
      setProjects((prev) => prev.filter((p) => p.id !== proj.id));
      setFeedback({ type: 'success', text: `Project "${proj.name}" archived.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const { seoCount, devCount, ongoingList, bottomList } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = (proj) => {
      if (!q) return true;
      return (
        String(proj.name || '').toLowerCase().includes(q) ||
        String(proj.client_name || '').toLowerCase().includes(q) ||
        String(proj.client_email || '').toLowerCase().includes(q) ||
        String(proj.client_phone || '').toLowerCase().includes(q) ||
        String(proj.assigned_members || '').toLowerCase().includes(q)
      );
    };

    const seoAll = projects.filter((p) => (p.category || 'seo') === 'seo');
    const devAll = projects.filter((p) => p.category === 'development');

    const activePool = (activeTab === 'development' ? devAll : seoAll).filter(matchesSearch);

    if (activeTab === 'development') {
      return {
        seoCount: seoAll.length,
        devCount: devAll.length,
        ongoingList: activePool.filter((p) => p.status !== 'Completed'),
        bottomList: activePool.filter((p) => p.status === 'Completed'),
      };
    }

    return {
      seoCount: seoAll.length,
      devCount: devAll.length,
      ongoingList: activePool.filter((p) => !isSeoStopped(p.status)),
      bottomList: activePool.filter((p) => isSeoStopped(p.status)),
    };
  }, [projects, activeTab, searchQuery]);

  const renderProjectRows = (rawList) => {
    const list =
      subTab === 'all'
        ? rawList
        : rawList.filter((p) => {
            if (subTab === 'ongoing') return p.status === 'In Progress' || p.status === 'Not Started' || p.status === 'Pending Client Approval';
            if (subTab === 'completed') return p.status === 'Completed' && !String(p.description || '').includes('Handover');
            if (subTab === 'stop') return p.status === 'On Hold' || p.status === 'Cancelled';
            if (subTab === 'handover') return p.status === 'Completed' && String(p.description || '').includes('Handover');
            return true;
          });
    if (list.length === 0) {
      return (
        <tr className="empty-state-row">
          <td colSpan={8}>
            <FolderKanban size={22} style={{ color: 'var(--text-muted)', marginBottom: 4 }} />
            <div>No projects in this section.</div>
          </td>
        </tr>
      );
    }

    return list.map((proj) => (
      <tr key={proj.id}>
        <td>
          <strong>{proj.name}</strong>
          {proj.assigned_members ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
              Team: {proj.assigned_members}
            </div>
          ) : null}
        </td>
        <td>
          <select
            className="badge badge-neutral"
            style={{ border: '1px solid var(--border-color)', cursor: 'pointer' }}
            value={proj.category === 'development' ? 'development' : 'seo'}
            onChange={(e) => handleQuickPatch(proj, { category: e.target.value })}
            aria-label={`Category for ${proj.name}`}
          >
            <option value="seo">SEO</option>
            <option value="development">Development</option>
          </select>
        </td>
        <td>
          {proj.client_name ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <User size={13} style={{ color: 'var(--text-muted)' }} />
              {proj.client_name}
            </span>
          ) : (
            '—'
          )}
        </td>
        <td>
          {(() => {
            const emails = getProjectEmailsList(proj);
            if (emails.length === 0) return '—';
            return (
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
            );
          })()}
        </td>
        <td>
          {proj.client_phone ? (
            <a href={`tel:${proj.client_phone}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Phone size={13} style={{ color: 'var(--text-muted)' }} />
              {proj.client_phone}
            </a>
          ) : (
            '—'
          )}
        </td>
        <td>
          <select
            className={`badge ${getStatusBadgeClass(proj.status)}`}
            style={{ border: 'none', cursor: 'pointer' }}
            value={
              proj.status === 'Completed' && String(proj.description || '').includes('Handover')
                ? 'handover'
                : proj.status === 'Completed'
                  ? 'Completed'
                  : proj.status === 'On Hold' || proj.status === 'Cancelled'
                    ? 'On Hold'
                    : 'In Progress'
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'handover') {
                const desc = String(proj.description || '');
                const nextDesc = desc.includes('Handover') ? desc : `${desc ? `${desc} | ` : ''}Handover Project`;
                handleQuickPatch(proj, { status: 'Completed', description: nextDesc });
              } else {
                const desc = String(proj.description || '').replace(/\s*\|\s*Handover Project/g, '').replace(/Handover Project/g, '').trim();
                handleQuickPatch(proj, { status: val, description: desc });
              }
            }}
            aria-label={`Status for ${proj.name}`}
          >
            <option value="In Progress">Ongoing</option>
            <option value="Completed">Completed</option>
            <option value="On Hold">Stop</option>
            <option value="handover">Handover</option>
          </select>
        </td>
        <td>
          <span className={`badge ${getPriorityBadgeClass(proj.priority)}`}>{proj.priority}</span>
        </td>
        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openEditModal(proj)}
            title="Edit project & client"
            style={{ marginRight: 6 }}
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleArchiveProject(proj)}
            title="Archive project"
          >
            <Trash2 size={13} />
          </button>
        </td>
      </tr>
    ));
  };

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
          <h1 className="page-title">Projects &amp; Client Contacts</h1>
          <p className="page-subtitle">
            Manage SEO &amp; Development projects, track ongoing vs completed/stopped work, and store client details.
          </p>
        </div>

        <div className="toolbar-actions">
          <div className="gm-search-wrap" style={{ minWidth: 220 }}>
            <Search size={15} />
            <input
              type="search"
              className="gm-search-input"
              placeholder="Search project, client, email, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <input
              type="url"
              placeholder="Paste Google Sheet URL..."
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              style={{
                padding: '0.42rem 0.65rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)',
                fontSize: '0.84rem',
                minWidth: '210px',
              }}
            />
            <button
              type="button"
              className="btn"
              disabled={fetchingSheet || !sheetUrl.trim()}
              onClick={async () => {
                setFetchingSheet(true);
                setFeedback(null);
                try {
                  const res = await fetch('/api/projects/import-sheet', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sheetUrl }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || 'Failed to fetch sheet');
                  const targetSheets = (data.sheets || []).filter((s) => s.name.toLowerCase().includes('project'));
                  const sheetsToImport = targetSheets.length > 0 ? targetSheets : (data.sheets || []).slice(0, 1);
                  let imported = 0;
                  for (const { name: sName, rows } of sheetsToImport) {
                    const sLower = sName.toLowerCase();
                    let curCat = sLower.includes('dev') ? 'development' : 'seo';
                    let curStatus = sLower.includes('stop') || sLower.includes('hold')
                      ? 'On Hold'
                      : sLower.includes('complete') || sLower.includes('done') || sLower.includes('handover')
                        ? 'Completed'
                        : 'In Progress';
                    let curHandover = sLower.includes('handover');
                    let ignoreSection = false;
                    for (const cols of rows) {
                      const joined = cols.map((c) => String(c || '').trim()).filter(Boolean).join(' ').toLowerCase();
                      if (!joined) continue;
                      if (joined.includes('keyword') && (joined.includes('volume') || joined.includes('url') || joined === 'keywords')) {
                        ignoreSection = true;
                        continue;
                      }
                      if (joined.includes('development ongoing')) { ignoreSection = false; curCat = 'development'; curStatus = 'In Progress'; curHandover = false; continue; }
                      if (joined.includes('development complete')) { ignoreSection = false; curCat = 'development'; curStatus = 'Completed'; curHandover = false; continue; }
                      if (joined.startsWith('stop project') || joined === 'hold') { ignoreSection = false; curCat = 'seo'; curStatus = 'On Hold'; curHandover = false; continue; }
                      if (joined.startsWith('handover project') || joined === 'handover') { ignoreSection = false; curCat = 'seo'; curStatus = 'Completed'; curHandover = true; continue; }
                      if (ignoreSection) continue;
                      const first = String(cols[0] || '').trim().toLowerCase();
                      const second = String(cols[1] || '').trim().toLowerCase();
                      if (first === 'sow' || first === 'project name' || second === 'url' || first === 'keywords') continue;
                      const name = curCat === 'development'
                        ? String(cols[0] || cols[1] || '').trim()
                        : String(cols[1] || cols[0] || '').trim();
                      if (!name || /^\d+$/.test(name) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(name)) continue;
                      const rowStatusRaw = String(cols[2] || '').trim().toLowerCase();
                      let status = curStatus;
                      if (rowStatusRaw === 'done' || rowStatusRaw === 'completed') status = 'Completed';
                      else if (rowStatusRaw === 'hold' || rowStatusRaw === 'stop' || rowStatusRaw === 'stopped') status = 'On Hold';
                      else if (rowStatusRaw === 'working on' || rowStatusRaw === 'ongoing') status = 'In Progress';
                      const team = String(cols[4] || '').trim();
                      const sow = String(cols[0] || '').trim();
                      const descParts = [];
                      if (curCat === 'seo' && sow) descParts.push(`SOW: ${sow}`);
                      if (curHandover) descParts.push('Handover Project');
                      const saveRes = await fetch('/api/projects', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          name,
                          category: curCat,
                          status,
                          priority: 'Medium',
                          assignedMembers: team,
                          description: descParts.join(' | '),
                        }),
                      });
                      if (saveRes.ok) imported += 1;
                    }
                  }
                  const listRes = await fetch('/api/projects');
                  if (listRes.ok) {
                    const listData = await listRes.json();
                    if (Array.isArray(listData.projects)) setProjects(listData.projects);
                  }
                  setSheetUrl('');
                  setFeedback({ type: 'success', text: `Imported ${imported} projects from Google Sheet.` });
                } catch (err) {
                  setFeedback({ type: 'error', text: err?.message || 'Failed to fetch Google Sheet.' });
                } finally {
                  setFetchingSheet(false);
                }
              }}
            >
              {fetchingSheet ? 'Fetching...' : 'Fetch Sheet'}
            </button>
          </div>

          <label className="btn" style={{ cursor: importingCsv ? 'wait' : 'pointer', margin: 0 }}>
            <span>{importingCsv ? 'Importing...' : 'Upload Excel / CSV'}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              style={{ display: 'none' }}
              disabled={importingCsv}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setImportingCsv(true);
                setFeedback(null);
                try {
                  const buf = await file.arrayBuffer();
                  const wb = XLSX.read(buf, { type: 'array' });
                  const targetSheetNames = wb.SheetNames.filter((n) => n.toLowerCase().includes('project'));
                  const sheetsToImport = targetSheetNames.length > 0 ? targetSheetNames : wb.SheetNames.slice(0, 1);
                  let imported = 0;

                  for (const sheetName of sheetsToImport) {
                    const sheet = wb.Sheets[sheetName];
                    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
                      .filter((r) => Array.isArray(r) && r.some((cell) => String(cell).trim() !== ''));
                    if (rows.length === 0) continue;

                    const sLower = sheetName.toLowerCase();
                    let curCat = sLower.includes('dev') ? 'development' : 'seo';
                    let curStatus = sLower.includes('stop') || sLower.includes('hold')
                      ? 'On Hold'
                      : sLower.includes('complete') || sLower.includes('done') || sLower.includes('handover')
                        ? 'Completed'
                        : 'In Progress';
                    let curHandover = sLower.includes('handover');

                    for (const cols of rows) {
                      const joined = cols.map((c) => String(c || '').trim()).filter(Boolean).join(' ').toLowerCase();
                      if (!joined) continue;

                      // Detect section banner rows inside the sheet
                      if (joined.includes('development ongoing')) { curCat = 'development'; curStatus = 'In Progress'; curHandover = false; continue; }
                      if (joined.includes('development complete')) { curCat = 'development'; curStatus = 'Completed'; curHandover = false; continue; }
                      if (joined.startsWith('stop project') || joined === 'hold') { curCat = 'seo'; curStatus = 'On Hold'; curHandover = false; continue; }
                      if (joined.startsWith('handover project') || joined === 'handover') { curCat = 'seo'; curStatus = 'Completed'; curHandover = true; continue; }

                      // Skip table header rows
                      const first = String(cols[0] || '').trim().toLowerCase();
                      const second = String(cols[1] || '').trim().toLowerCase();
                      if (first === 'sow' || first === 'project name' || second === 'url') continue;

                      // Extract project name (col 1 for SEO URLs, col 0 for Development Project Name)
                      const name = curCat === 'development'
                        ? String(cols[0] || cols[1] || '').trim()
                        : String(cols[1] || cols[0] || '').trim();
                      if (!name) continue;

                      const rowStatusRaw = String(cols[2] || '').trim().toLowerCase();
                      let status = curStatus;
                      if (rowStatusRaw === 'done' || rowStatusRaw === 'completed') status = 'Completed';
                      else if (rowStatusRaw === 'hold' || rowStatusRaw === 'stop' || rowStatusRaw === 'stopped') status = 'On Hold';
                      else if (rowStatusRaw === 'working on' || rowStatusRaw === 'ongoing') status = 'In Progress';

                      const team = String(cols[4] || '').trim();
                      const sow = String(cols[0] || '').trim();
                      const descParts = [];
                      if (curCat === 'seo' && sow) descParts.push(`SOW: ${sow}`);
                      if (curHandover) descParts.push('Handover Project');

                      const res = await fetch('/api/projects', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          name,
                          category: curCat,
                          status,
                          priority: 'Medium',
                          assignedMembers: team,
                          description: descParts.join(' | '),
                        }),
                      });
                      if (res.ok) imported += 1;
                    }
                  }
                  const listRes = await fetch('/api/projects');
                  if (listRes.ok) {
                    const listData = await listRes.json();
                    if (Array.isArray(listData.projects)) setProjects(listData.projects);
                  }
                  setFeedback({ type: 'success', text: `Imported ${imported} projects from ${file.name}.` });
                } catch (err) {
                  setFeedback({ type: 'error', text: err?.message || 'Failed to import file.' });
                } finally {
                  setImportingCsv(false);
                }
              }}
            />
          </label>

          <button
            type="button"
            className="btn"
            onClick={handleSyncGmailLabels}
            disabled={syncingLabels}
          >
            <RefreshCw size={15} className={syncingLabels ? 'spin-icon' : ''} />
            <span>{syncingLabels ? 'Syncing...' : 'Sync Gmail Labels'}</span>
          </button>

          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* SEO vs Development Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div className="gm-folder-tabs" role="tablist" aria-label="Project categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'seo'}
            className={`gm-folder-tab ${activeTab === 'seo' ? 'active' : ''}`}
            onClick={() => setActiveTab('seo')}
          >
            <Globe size={15} />
            <span>SEO</span>
            <span className="gm-tab-count">{seoCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'development'}
            className={`gm-folder-tab ${activeTab === 'development' ? 'active' : ''}`}
            onClick={() => setActiveTab('development')}
          >
            <Code2 size={15} />
            <span>Development</span>
            <span className="gm-tab-count">{devCount}</span>
          </button>
        </div>

        <Link href="/emails" className="btn btn-sm">
          <Mail size={14} />
          <span>Open Mailbox</span>
        </Link>
      </div>

      {/* Sub-tabs: All / Ongoing / Completed / Stop / Handover */}
      <div className="toolbar" style={{ gap: '0.45rem', flexWrap: 'wrap', marginBottom: 16 }} role="tablist" aria-label="Project status sub-tabs">
        {[
          { id: 'all', label: 'All' },
          { id: 'ongoing', label: 'Ongoing' },
          { id: 'completed', label: 'Completed' },
          { id: 'stop', label: 'Stop' },
          { id: 'handover', label: 'Handover' },
        ].map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={subTab === st.id}
            className={`btn btn-sm ${subTab === st.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setSubTab(st.id)}
          >
            {st.label}
          </button>
        ))}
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
          <button type="button" className="btn btn-sm" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Section 1: Ongoing / Working On */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {activeTab === 'development'
                ? `Ongoing / Working On (${ongoingList.length})`
                : `Ongoing SEO Projects (${ongoingList.length})`}
            </h2>
            <p className="card-subtitle">
              {activeTab === 'development'
                ? 'Active development projects — change status to Completed to move below'
                : 'Active SEO projects — change status to Stopped to move below'}
            </p>
          </div>
          <span className="badge badge-info">Active</span>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Category</th>
                <th>Client Name</th>
                <th>Client Email ID</th>
                <th>Phone Number</th>
                <th>Status</th>
                <th>Priority</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>{renderProjectRows(ongoingList)}</tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Completed (Development) or Stopped (SEO) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {activeTab === 'development' ? (
                <>
                  <CheckCircle2 size={18} style={{ color: 'var(--success)' }} />
                  <span>Completed Projects ({bottomList.length})</span>
                </>
              ) : (
                <>
                  <PauseCircle size={18} style={{ color: 'var(--warning)' }} />
                  <span>Stopped SEO Projects ({bottomList.length})</span>
                </>
              )}
            </h2>
            <p className="card-subtitle">
              {activeTab === 'development'
                ? 'Completed development projects — switch status to Working On to reopen'
                : 'Stopped or paused SEO projects — switch status to Ongoing to resume'}
            </p>
          </div>
          <span className={`badge ${activeTab === 'development' ? 'badge-success' : 'badge-warning'}`}>
            {activeTab === 'development' ? 'Completed' : 'Stopped'}
          </span>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Category</th>
                <th>Client Name</th>
                <th>Client Email ID</th>
                <th>Phone Number</th>
                <th>Status</th>
                <th>Priority</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>{renderProjectRows(bottomList)}</tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="gm-modal-backdrop" onClick={() => !saving && setModalOpen(false)}>
          <form
            className="gm-modal"
            style={{ maxWidth: 520 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProject}
          >
            <div className="gm-modal-head">
              <h3>{form.id ? 'Edit Project & Client' : 'Create New Project'}</h3>
              <button type="button" className="gm-icon-circle" onClick={() => setModalOpen(false)} aria-label="Close modal">
                <X size={15} />
              </button>
            </div>
            <p className="gm-modal-sub">
              Save project category (SEO / Development) along with client name, email ID, and phone number.
            </p>

            <div className="gm-modal-fields">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Project Name *</span>
                  <input
                    type="text"
                    className="gm-modal-input"
                    placeholder="e.g. Divinus Care, Kundu Infracom..."
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    autoFocus
                    required
                  />
                </label>

                <label className="gm-modal-label">
                  <span>Category *</span>
                  <select
                    className="gm-modal-input"
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  >
                    <option value="seo">SEO</option>
                    <option value="development">Development</option>
                  </select>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Client Name</span>
                  <input
                    type="text"
                    className="gm-modal-input"
                    placeholder="e.g. Premnath Ghosh"
                    value={form.clientName}
                    onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))}
                  />
                </label>

                <label className="gm-modal-label">
                  <span>Client Phone Number</span>
                  <input
                    type="tel"
                    className="gm-modal-input"
                    placeholder="e.g. +91 98765 43210"
                    value={form.clientPhone}
                    onChange={(e) => setForm((f) => ({ ...f, clientPhone: e.target.value }))}
                  />
                </label>
              </div>

              <div className="gm-modal-label">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Client Email IDs</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setForm((f) => ({ ...f, clientEmails: [...f.clientEmails, ''] }))
                    }
                  >
                    <Plus size={13} />
                    <span>Add Email</span>
                  </button>
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {form.clientEmails.map((em, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        type="email"
                        className="gm-modal-input"
                        placeholder={`e.g. client${idx + 1}@company.com`}
                        value={em}
                        onChange={(e) =>
                          setForm((f) => {
                            const next = [...f.clientEmails];
                            next[idx] = e.target.value;
                            return { ...f, clientEmails: next };
                          })
                        }
                      />
                      {form.clientEmails.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              clientEmails: f.clientEmails.filter((_, i) => i !== idx),
                            }))
                          }
                          title="Remove email"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Status</span>
                  <select
                    className="gm-modal-input"
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="gm-modal-label">
                  <span>Priority</span>
                  <select
                    className="gm-modal-input"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  >
                    {ALL_PRIORITIES.map((pr) => (
                      <option key={pr} value={pr}>
                        {pr}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="gm-modal-label">
                  <span>Start Date</span>
                  <input
                    type="date"
                    className="gm-modal-input"
                    value={form.startDate}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                  />
                </label>

                <label className="gm-modal-label">
                  <span>Expected Completion</span>
                  <input
                    type="date"
                    className="gm-modal-input"
                    value={form.expectedCompletionDate}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, expectedCompletionDate: e.target.value }))
                    }
                  />
                </label>
              </div>

              <label className="gm-modal-label">
                <span>Assigned Members</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  placeholder="e.g. Sayak, Prachi, Riya"
                  value={form.assignedMembers}
                  onChange={(e) => setForm((f) => ({ ...f, assignedMembers: e.target.value }))}
                />
              </label>
            </div>

            <div className="gm-modal-actions">
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving || !form.name.trim()}>
                {saving ? 'Saving...' : form.id ? 'Update Project' : 'Save Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
