'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  FolderPlus,
  Inbox,
  Info,
  KeyRound,
  Layers,
  Link2Off,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import AppShell from './AppShell';

const GMAIL_FOLDERS = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'sent', label: 'Sent & Archive', icon: Send },
  { id: 'all', label: 'AI Assistant', icon: Sparkles },
];

const WORK_TABS = [
  { id: 'work_pending', label: 'Follow-ups', icon: Clock },
  { id: 'work_completed', label: 'Completed', icon: CheckCircle2 },
];

const PM_WORKSPACE_LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/tasks', label: 'My Tasks' },
  { href: '/projects', label: 'Projects' },
  { href: '/clients', label: 'Clients' },
  { href: '/tasks', label: 'Pending Approvals' },
  { href: '/tasks', label: 'Deadlines' },
  { href: '/', label: 'Team Workload' },
  { href: '/reports', label: 'Reports' },
];

const REPLY_TONES = [
  'Professional',
  'Friendly',
  'Short & Direct',
  'Polite Follow-up',
  'Acknowledge Receipt',
  'Request Info',
];

const COMPOSE_TEMPLATES = [
  {
    id: 'monthly_report',
    label: 'Monthly SEO / Progress Report',
    subject: 'Monthly Progress Report — [Project Name]',
    body: 'Hi [Client Name],\n\nPlease find attached the monthly performance and progress report for your review.\n\nKey highlights this month:\n- \n- \n\nLet us know if you have any questions or would like to schedule a quick call.\n\nBest regards,',
  },
  {
    id: 'approval_request',
    label: 'Client Approval Request',
    subject: 'Approval Needed: [Deliverable Name]',
    subjectPrefix: '',
    body: 'Hi [Client Name],\n\nWe have completed the latest draft for [Deliverable Name] and would love your review and sign-off.\n\nPlease confirm if we can proceed to the next stage.\n\nBest regards,',
  },
  {
    id: 'revision_update',
    label: 'Revision / Feedback Update',
    subject: 'Updated Deliverable — [Project Name]',
    body: 'Hi [Client Name],\n\nThank you for your feedback! We have updated the items as requested and attached/linked the revised version for your review.\n\nBest regards,',
  },
  {
    id: 'followup',
    label: 'Polite Follow-up',
    subject: 'Following up: [Project Name]',
    body: 'Hi [Client Name],\n\nJust following up on our previous email to see if you had a chance to review it. Please let us know how you would like to proceed.\n\nBest regards,',
  },
];

function getFollowUpSlaBadge(msg, workItem) {
  if (!workItem || (workItem.work_status !== 'pending' && workItem.work_status !== 'in_progress')) {
    return null;
  }
  const refTime = msg.internalDate
    ? new Date(msg.internalDate).getTime()
    : workItem.updated_at
      ? new Date(workItem.updated_at).getTime()
      : 0;
  if (!refTime || Number.isNaN(refTime)) return null;
  const ageHours = (Date.now() - refTime) / (1000 * 60 * 60);
  if (ageHours >= 48) return { label: 'Overdue 48h+', cls: 'badge-danger' };
  if (ageHours >= 24) return { label: 'Follow-up 24h+', cls: 'badge-warning' };
  return null;
}

const AVATAR_PALETTE = [
  { bg: 'rgba(79, 70, 229, 0.14)', fg: '#4f46e5' },
  { bg: 'rgba(2, 132, 199, 0.14)', fg: '#0284c7' },
  { bg: 'rgba(22, 163, 74, 0.14)', fg: '#16a34a' },
  { bg: 'rgba(217, 119, 6, 0.14)', fg: '#d97706' },
  { bg: 'rgba(225, 29, 72, 0.14)', fg: '#e11d48' },
  { bg: 'rgba(124, 58, 237, 0.14)', fg: '#7c3aed' },
  { bg: 'rgba(13, 148, 136, 0.14)', fg: '#0d9488' },
];

function getWorkBadgeMeta(status) {
  if (status === 'completed') return { label: 'Completed', cls: 'badge-success' };
  if (status === 'in_progress') return { label: 'In Progress', cls: 'badge-info' };
  if (status === 'pending') return { label: 'Pending Work', cls: 'badge-warning' };
  return null;
}

function getAvatarTone(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function getCategoryBadgeClass(category = '') {
  if (category === 'Urgent / Action Needed') return 'badge-danger';
  if (category === 'Approval Request') return 'badge-warning';
  if (category === 'Client Project' || category === 'Meeting / Schedule') return 'badge-info';
  if (category === 'Invoice / Billing') return 'badge-success';
  return 'badge-neutral';
}

function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(internalDate, fallbackDate) {
  const parsed = internalDate ? new Date(internalDate) : new Date(fallbackDate);
  if (Number.isNaN(parsed.getTime())) return fallbackDate || '—';
  const now = new Date();
  if (parsed.toDateString() === now.toDateString()) {
    return parsed.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(parsed.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function parseFromHeader(fromHeader = '') {
  const trimmed = String(fromHeader || '').trim();
  if (!trimmed) return { name: 'Unknown Sender', email: '' };
  const match = trimmed.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
  if (match) {
    const name = match[1].trim();
    const email = match[2].trim();
    return { name: name || email, email };
  }
  const clean = trimmed.replace(/^<|>$/g, '');
  return { name: clean, email: clean.includes('@') ? clean : '' };
}

function getSenderInitials(name = '') {
  const parts = String(name || 'U')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || 'U').slice(0, 2).toUpperCase();
}

function formatLabelBadge(label = '') {
  const map = {
    INBOX: 'Inbox',
    UNREAD: 'Unread',
    SENT: 'Sent',
    IMPORTANT: 'Important',
    STARRED: 'Starred',
    CATEGORY_PERSONAL: 'Primary',
    CATEGORY_UPDATES: 'Updates',
    CATEGORY_PROMOTIONS: 'Promotions',
    CATEGORY_SOCIAL: 'Social',
    CATEGORY_FORUMS: 'Forums',
  };
  return map[label] || null;
}

function buildEmailHtmlSrcDoc(rawHtml) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<base target="_blank" rel="noopener noreferrer" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14.5px;
    line-height: 1.7;
    overflow-wrap: anywhere;
  }
  .email-root {
    padding: 24px 28px;
    max-width: 100%;
    overflow-x: auto;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100%; }
  a { color: #4f46e5; }
  pre, code { white-space: pre-wrap; word-break: break-word; }
</style>
</head>
<body>
  <div class="email-root">${rawHtml}</div>
</body>
</html>`;
}

export default function GmailClient({
  user,
  initialConnection,
  dbConnected = false,
  oauthConfigured = false,
  nylasConfigured = false,
  geminiConfigured = false,
  justConnected = false,
  initialTab = 'inbox',
  initialOpenId = '',
  errorCode = '',
  errorDetail = '',
}) {
  const validTabs = new Set([
    'inbox',
    'unread',
    'seen',
    'sent',
    'all',
    'work_pending',
    'work_completed',
  ]);
  const safeInitialTab = validTabs.has(initialTab) ? initialTab : 'inbox';

  const [connection, setConnection] = useState(initialConnection);
  const [showConnectionDetails, setShowConnectionDetails] = useState(false);
  const [replyAttachments, setReplyAttachments] = useState([]);

  // Gmail App Password (IMAP/SMTP) connect state
  const [showAppPasswordModal, setShowAppPasswordModal] = useState(false);
  const [appPasswordEmail, setAppPasswordEmail] = useState(
    initialConnection?.gmailAddress || user?.email || ''
  );
  const [appPasswordValue, setAppPasswordValue] = useState('');
  const [showAppPassword, setShowAppPassword] = useState(false);
  const [connectingAppPassword, setConnectingAppPassword] = useState(false);
  const [appPasswordError, setAppPasswordError] = useState('');

  const [folder, setFolder] = useState(safeInitialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState([]);
  const [nextPageToken, setNextPageToken] = useState(null);
  const [resultEstimate, setResultEstimate] = useState(0);

  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Gemini AI Smart Filter state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiFiltering, setAiFiltering] = useState(false);
  const [aiTags, setAiTags] = useState({});
  const [activeAiCategory, setActiveAiCategory] = useState('ALL');
  const [aiPromptActive, setAiPromptActive] = useState(false);

  // Selected Email Reader state
  const [selectedId, setSelectedId] = useState(null);
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [viewMode, setViewMode] = useState('html');
  const [showFullRecipients, setShowFullRecipients] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(480);

  // Gemini AI Auto-Reply composer state
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyTone, setReplyTone] = useState('Professional');
  const [replyInstructions, setReplyInstructions] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftNoReplyWarning, setDraftNoReplyWarning] = useState(false);
  const [generatingReply, setGeneratingReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Coordinator Work Queue state (Pending / In Progress / Completed)
  const [workItemsMap, setWorkItemsMap] = useState({});
  const [savingWorkId, setSavingWorkId] = useState(null);
  const [workNoteDraft, setWorkNoteDraft] = useState('');
  const [autoSyncing, setAutoSyncing] = useState(false);

  // Project Labels & Right-Click Context Menu state
  const [projects, setProjects] = useState([]);
  const [activeProjectFilter, setActiveProjectFilter] = useState('ALL');
  const [contextMenu, setContextMenu] = useState(null); // { x, y, msg }
  const [showMoveSubmenu, setShowMoveSubmenu] = useState(false);
  const [projectModalMsg, setProjectModalMsg] = useState(null); // msg object or 'standalone'
  const [newProjectName, setNewProjectName] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);
  const [syncingLabels, setSyncingLabels] = useState(false);
  const [needsModifyReconnect, setNeedsModifyReconnect] = useState(false);

  // Thread grouping & thread messages state
  const [groupThreads, setGroupThreads] = useState(true);
  const [threadMessages, setThreadMessages] = useState([]);

  // Compose New Email state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sendingCompose, setSendingCompose] = useState(false);

  // Create Task from Email modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [extractingTask, setExtractingTask] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    assignedTo: '',
    priority: 'Medium',
    dueDate: '',
    projectId: '',
    projectName: '',
  });

  const [feedback, setFeedback] = useState(
    justConnected
      ? { type: 'success', text: 'Gmail account connected successfully.' }
      : errorCode
        ? { type: 'error', text: errorDetail || `Google OAuth failed (${errorCode}).` }
        : null
  );

  const [previewAttachment, setPreviewAttachment] = useState(null); // { url, filename, mimeType }

  const stopAllRef = useRef(false);
  const iframeRef = useRef(null);
  const replyPanelRef = useRef(null);
  const folderCacheRef = useRef({});

  const fetchBatch = useCallback(
    async ({
      targetFolder = folder,
      targetQuery = searchQuery,
      pageToken = '',
      append = false,
      force = false,
    } = {}) => {
      if (!connection.connected) return null;

      const cacheKey = `${targetFolder}:${targetQuery.trim()}`;
      if (!append && !force) {
        const memCached = folderCacheRef.current[cacheKey];
        if (memCached && Date.now() - memCached.ts < 60_000) {
          setMessages(memCached.messages);
          setNextPageToken(memCached.nextPageToken);
          setResultEstimate(memCached.resultEstimate);
          return { messages: memCached.messages, fromCache: true };
        }
      }

      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
      }

      try {
        const params = new URLSearchParams({
          folder: targetFolder,
          maxResults: '25',
        });
        if (targetQuery.trim()) params.set('q', targetQuery.trim());
        if (pageToken) params.set('pageToken', pageToken);

        const res = await fetch(`/api/gmail/messages?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load Gmail messages');
        }

        const incoming = Array.isArray(data.messages) ? data.messages : [];
        let merged = incoming;
        setMessages((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((m) => m.id));
          merged = [...prev, ...incoming.filter((m) => !seen.has(m.id))];
          return merged;
        });
        setNextPageToken(data.nextPageToken || null);
        if (typeof data.resultSizeEstimate === 'number') {
          setResultEstimate(data.resultSizeEstimate);
        }

        folderCacheRef.current[cacheKey] = {
          ts: Date.now(),
          messages: merged,
          nextPageToken: data.nextPageToken || null,
          resultEstimate: Number(data.resultSizeEstimate || 0),
        };

        return data;
      } catch (err) {
        setFeedback({ type: 'error', text: err.message });
        return null;
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [connection.connected, folder, searchQuery]
  );

  const handleOpenEmail = useCallback(async (messageId, threadId = null) => {
    setSelectedId(messageId);
    setLoadingEmail(true);
    setEmailError('');
    setShowFullRecipients(false);
    setReplyOpen(false);
    setDraftBody('');
    setDraftSubject('');
    setDraftNoReplyWarning(false);
    setThreadMessages([]);
    setIframeHeight(480);

    try {
      const res = await fetch(`/api/gmail/messages/${encodeURIComponent(messageId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to open email');
      }
      setSelectedEmail(data);
      setViewMode(data.bodyHtml ? 'html' : 'text');
      const baseSubject = String(data.subject || '(No Subject)');
      setDraftSubject(/^re:/i.test(baseSubject) ? baseSubject : `Re: ${baseSubject}`);
      setWorkNoteDraft(workItemsMap[messageId]?.note || '');
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, unread: false } : m))
      );

      const targetThreadId = threadId || data.threadId;
      if (groupThreads && targetThreadId) {
        fetch(`/api/gmail/threads/${encodeURIComponent(targetThreadId)}`, { cache: 'no-store' })
          .then((tr) => (tr.ok ? tr.json() : null))
          .then((td) => {
            if (Array.isArray(td?.messages) && td.messages.length > 1) {
              setThreadMessages(td.messages);
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      setEmailError(err.message);
      setSelectedEmail(null);
    } finally {
      setLoadingEmail(false);
    }
  }, [workItemsMap, groupThreads]);

  const fetchWorkItems = useCallback(async () => {
    if (!connection.connected) return;
    try {
      const res = await fetch('/api/gmail/work-items', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const nextMap = {};
      for (const item of data.items || []) {
        nextMap[item.gmail_message_id] = item;
      }
      setWorkItemsMap(nextMap);
    } catch {
      // Ignore transient load error
    }
  }, [connection.connected]);

  const fetchProjects = useCallback(async () => {
    if (!connection.connected) return;
    try {
      const res = await fetch('/api/gmail/projects', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setProjects(Array.isArray(data.projects) ? data.projects : []);
    } catch {
      // Ignore transient load error
    }
  }, [connection.connected]);

  const runAutoSync = useCallback(
    async (loadedMessages = []) => {
      if (!connection.connected) return;
      setAutoSyncing(true);
      try {
        const res = await fetch('/api/gmail/auto-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: loadedMessages.slice(0, 25) }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const nextMap = {};
        for (const item of data.items || []) {
          nextMap[item.gmail_message_id] = item;
        }
        setWorkItemsMap(nextMap);

        const parts = [];
        if (data.autoAddedCount > 0) {
          parts.push(`${data.autoAddedCount} added to Pending Work`);
        }
        if (data.autoCompletedCount > 0) {
          parts.push(`${data.autoCompletedCount} moved to Completed`);
        }
        if (parts.length > 0) {
          setFeedback({
            type: 'success',
            text: `Auto-synced: ${parts.join(', ')}.`,
          });
        }
      } catch {
        // Non-fatal background auto-sync
      } finally {
        setAutoSyncing(false);
      }
    },
    [connection.connected]
  );

  useEffect(() => {
    if (connection.connected) {
      fetchWorkItems();
      fetchProjects();
      const fetchTarget = folder.startsWith('work_') ? 'inbox' : folder;
      fetchBatch({ targetFolder: fetchTarget, targetQuery: searchQuery, append: false }).then(
        (data) => {
          if (data?.messages?.length) {
            runAutoSync(data.messages);
          }
        }
      );
      if (initialOpenId) {
        handleOpenEmail(initialOpenId);
      }
    }
    // Load initial inbox and auto-sync automatically when connected
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection.connected]);

  const handleFolderChange = (nextFolder) => {
    stopAllRef.current = true;
    setLoadingAll(false);
    setFolder(nextFolder);
    setSelectedId(null);
    setSelectedEmail(null);
    setAiTags({});
    setActiveAiCategory('ALL');
    setAiPromptActive(false);
    if (!nextFolder.startsWith('work_')) {
      fetchBatch({ targetFolder: nextFolder, targetQuery: searchQuery, append: false });
    }
  };

  useEffect(() => {
    if (!contextMenu) return undefined;
    const closeMenu = () => {
      setContextMenu(null);
      setShowMoveSubmenu(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      document.removeEventListener('click', closeMenu);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [contextMenu]);

  const handleRowContextMenu = (event, msg) => {
    event.preventDefault();
    const menuWidth = 240;
    const menuHeight = 260;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 12);
    setShowMoveSubmenu(false);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), msg });
  };

  const handleGmailRowAction = async (msg, action) => {
    setContextMenu(null);
    setNeedsModifyReconnect(false);
    try {
      const res = await fetch('/api/gmail/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, messageId: msg.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.needsReconnect) {
          setNeedsModifyReconnect(true);
        }
        throw new Error(data.error || 'Action failed');
      }

      if (action === 'trash') {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        setWorkItemsMap((prev) => {
          const copy = { ...prev };
          delete copy[msg.id];
          return copy;
        });
        if (selectedId === msg.id) {
          setSelectedId(null);
          setSelectedEmail(null);
        }
        setFeedback({ type: 'success', text: 'Email moved to Trash.' });
      } else {
        const nextUnread = action === 'mark_unread';
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, unread: nextUnread } : m))
        );
        setFeedback({
          type: 'success',
          text: nextUnread ? 'Marked as Unread.' : 'Marked as Read.',
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAssignProjectLabel = async (msg, projectLabel) => {
    setContextMenu(null);
    setShowMoveSubmenu(false);
    const id = msg.id || msg.gmail_message_id;
    const parsed = parseFromHeader(msg.from || msg.sender_email || '');
    setSavingWorkId(id);

    try {
      const res = await fetch('/api/gmail/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gmailMessageId: id,
          gmailThreadId: msg.threadId || msg.gmail_thread_id || null,
          senderName: msg.sender_name || parsed.name,
          senderEmail: msg.sender_email || parsed.email,
          subject: msg.subject || '(No Subject)',
          snippet: msg.snippet || '',
          projectLabel: projectLabel || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to assign project label');
      }
      if (data.item) {
        setWorkItemsMap((prev) => ({ ...prev, [id]: data.item }));
      }
      setFeedback({
        type: 'success',
        text: projectLabel
          ? `Moved email to project "${projectLabel}".`
          : 'Removed project label from email.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingWorkId(null);
    }
  };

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
        text: `Synced ${data.totalGmailLabels || 0} Gmail labels (${data.addedCount || 0} new added to Projects).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSyncingLabels(false);
    }
  };

  const openCreateProjectModal = (target) => {
    setNewProjectName('');
    setProjectModalMsg(target || 'standalone');
  };

  const handleCreateProjectLabel = async (event) => {
    event.preventDefault();
    const cleanName = newProjectName.trim();
    if (!cleanName) return;
    setCreatingProject(true);

    try {
      const res = await fetch('/api/gmail/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create project label');
      }

      if (data.project) {
        setProjects((prev) => {
          const filtered = prev.filter(
            (p) => p.name.toLowerCase() !== data.project.name.toLowerCase()
          );
          return [...filtered, data.project].sort((a, b) => a.name.localeCompare(b.name));
        });
      }

      const targetMsg = projectModalMsg && projectModalMsg !== 'standalone' ? projectModalMsg : null;
      setProjectModalMsg(null);
      setNewProjectName('');

      if (targetMsg) {
        await handleAssignProjectLabel(targetMsg, data.project?.name || cleanName);
      } else {
        setFeedback({ type: 'success', text: `Project label "${cleanName}" created.` });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCreatingProject(false);
    }
  };

  const handleOpenCreateTaskFromEmail = async (msgSource) => {
    setContextMenu(null);
    setTaskModalOpen(true);
    setExtractingTask(true);

    const fallbackSubject = msgSource?.subject || 'Follow up on email';
    setTaskForm({
      title: fallbackSubject,
      description: msgSource?.snippet || '',
      assignedTo: '',
      priority: 'Medium',
      dueDate: '',
      projectId: projects[0]?.id ? String(projects[0].id) : '',
      projectName: '',
    });

    try {
      const payload = msgSource?.bodyText || msgSource?.bodyHtml
        ? { email: msgSource }
        : { messageId: msgSource?.id };
      const res = await fetch('/api/gmail/ai-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.task) {
        const matchedProj = projects.find(
          (p) => p.name.toLowerCase() === String(data.task.suggestedProjectName || '').toLowerCase()
        );
        setTaskForm({
          title: data.task.title || fallbackSubject,
          description: data.task.description || '',
          assignedTo: data.task.assignedTo || '',
          priority: data.task.priority || 'Medium',
          dueDate: data.task.dueDate || '',
          projectId: matchedProj ? String(matchedProj.id) : projects[0]?.id ? String(projects[0].id) : '',
          projectName: matchedProj ? '' : data.task.suggestedProjectName || '',
        });
      }
    } catch {
      // Keep fallback values
    } finally {
      setExtractingTask(false);
    }
  };

  const handleSaveExtractedTask = async (event) => {
    event.preventDefault();
    if (!taskForm.title.trim()) return;
    setSavingTask(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(taskForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save task');
      setTaskModalOpen(false);
      setFeedback({ type: 'success', text: `Task "${taskForm.title}" added to Tasks & Approvals.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingTask(false);
    }
  };

  const handleConnectAppPassword = async (event) => {
    event.preventDefault();
    setAppPasswordError('');
    setConnectingAppPassword(true);
    try {
      const res = await fetch('/api/gmail/connect-app-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gmailAddress: appPasswordEmail.trim(),
          appPassword: appPasswordValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to connect Gmail with App Password.');
      }
      setConnection(data.connection);
      setAppPasswordValue('');
      setShowAppPasswordModal(false);
      setFeedback({
        type: 'success',
        text: `Gmail connected via App Password (${data.connection.gmailAddress}) — loading your inbox...`,
      });
      setMessages([]);
      setNextPageToken(null);
      setSelectedId(null);
      setSelectedEmail(null);
      await fetchBatch({ targetFolder: 'inbox', targetQuery: '', append: false, force: true });
    } catch (err) {
      setAppPasswordError(err?.message || 'Could not verify Gmail App Password.');
    } finally {
      setConnectingAppPassword(false);
    }
  };

  const handleSendCompose = async (event) => {
    event.preventDefault();
    if (!composeTo.trim() || !composeBody.trim()) return;
    setSendingCompose(true);
    try {
      const res = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: composeTo.trim(),
          subject: composeSubject.trim() || '(No Subject)',
          bodyText: composeBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send email');
      setComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setFeedback({ type: 'success', text: `Email sent to ${composeTo.trim()}!` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSendingCompose(false);
    }
  };

  const handleUpdateWorkStatus = async (msgObj, workStatus, customNote = undefined) => {
    const id = msgObj.id || msgObj.gmail_message_id;
    if (!id) return;
    setSavingWorkId(id);
    const parsed = parseFromHeader(msgObj.from || msgObj.sender_email || '');

    try {
      const res = await fetch('/api/gmail/work-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gmailMessageId: id,
          gmailThreadId: msgObj.threadId || msgObj.gmail_thread_id || null,
          senderName: msgObj.sender_name || parsed.name,
          senderEmail: msgObj.sender_email || parsed.email,
          subject: msgObj.subject || '(No Subject)',
          snippet: msgObj.snippet || '',
          workStatus,
          note: customNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update work status');
      }

      setWorkItemsMap((prev) => {
        const copy = { ...prev };
        if (data.removed) {
          delete copy[id];
        } else if (data.item) {
          copy[id] = data.item;
        }
        return copy;
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingWorkId(null);
    }
  };

  const handleSearch = (nextQuery) => {
    stopAllRef.current = true;
    setLoadingAll(false);
    setSearchQuery(nextQuery);
    setSelectedId(null);
    setSelectedEmail(null);
    fetchBatch({ targetFolder: folder, targetQuery: nextQuery, append: false });
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    handleSearch(searchQuery);
  };

  const handleLoadAll = async () => {
    if (!nextPageToken || loadingAll) return;
    stopAllRef.current = false;
    setLoadingAll(true);
    setFeedback(null);

    let cursor = nextPageToken;
    let totalFetched = messages.length;

    try {
      while (cursor && !stopAllRef.current) {
        const data = await fetchBatch({
          targetFolder: folder,
          targetQuery: searchQuery,
          pageToken: cursor,
          append: true,
        });
        if (!data) break;
        totalFetched += data.messages?.length || 0;
        cursor = data.nextPageToken || null;
      }

      if (!stopAllRef.current) {
        setFeedback({
          type: 'success',
          text: `All emails loaded (${totalFetched} messages).`,
        });
      }
    } finally {
      setLoadingAll(false);
    }
  };

  const handleStopLoadAll = () => {
    stopAllRef.current = true;
    setLoadingAll(false);
  };

  const handleRunAiFilter = async (customPromptOverride = aiPrompt) => {
    if (!geminiConfigured || messages.length === 0) return;
    setAiFiltering(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/gmail/ai-filter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.slice(0, 40),
          customPrompt: customPromptOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini AI filter failed');
      }

      const nextTags = data.classifications || {};
      setAiTags((prev) => ({ ...prev, ...nextTags }));
      setAiPromptActive(Boolean(customPromptOverride.trim()));
      setActiveAiCategory('ALL');

      const totalTagged = Object.keys(nextTags).length;
      const needsReplyCount = Object.values(nextTags).filter((t) => t.needsReply).length;
      setFeedback({
        type: 'success',
        text: customPromptOverride.trim()
          ? `Gemini filtered ${totalTagged} emails for "${customPromptOverride.trim()}".`
          : `Gemini categorized ${totalTagged} emails (${needsReplyCount} need reply).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setAiFiltering(false);
    }
  };

  const handleClearAiFilter = () => {
    setAiPrompt('');
    setAiPromptActive(false);
    setActiveAiCategory('ALL');
  };

  const handleGenerateAiReply = async () => {
    if (!selectedEmail || !geminiConfigured) return;
    setReplyOpen(true);
    setGeneratingReply(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/gmail/ai-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: selectedEmail,
          tone: replyTone,
          instructions: replyInstructions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI reply');
      }

      setDraftSubject(data.subject || draftSubject);
      setDraftBody(data.replyText || '');
      setDraftNoReplyWarning(Boolean(data.isNoReplySender));

      setTimeout(() => {
        replyPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setGeneratingReply(false);
    }
  };

  const handleSendReply = async (event) => {
    event.preventDefault();
    if (!selectedEmail || !draftBody.trim()) return;

    const replyTarget = selectedEmail.replyTo || selectedEmail.from;
    const parsedTarget = parseFromHeader(replyTarget);
    const recipientEmail = parsedTarget.email || replyTarget;
    const senderParsed = parseFromHeader(selectedEmail.from);

    setSendingReply(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: recipientEmail,
          subject: draftSubject,
          bodyText: draftBody,
          messageId: selectedEmail.id,
          threadId: selectedEmail.threadId,
          inReplyTo: selectedEmail.messageIdHeader || '',
          references: selectedEmail.referencesHeader || selectedEmail.messageIdHeader || '',
          senderName: senderParsed.name,
          senderEmail: senderParsed.email,
          originalSubject: selectedEmail.subject,
          attachments: replyAttachments,
        }),
      });
      const data = await res.json();
      if (res.ok) setReplyAttachments([]);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send Gmail reply');
      }

      if (data.workItem) {
        setWorkItemsMap((prev) => ({
          ...prev,
          [selectedEmail.id]: data.workItem,
        }));
      }

      setReplyOpen(false);
      setDraftBody('');
      setReplyInstructions('');
      setFeedback({
        type: 'success',
        text: `Reply sent to ${recipientEmail} & moved to Completed!`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSendingReply(false);
    }
  };

  const handleCloseReader = () => {
    setSelectedId(null);
    setSelectedEmail(null);
    setEmailError('');
    setReplyOpen(false);
  };

  const handleIframeLoad = () => {
    const updateHeight = () => {
      try {
        const doc = iframeRef.current?.contentDocument;
        if (doc?.body) {
          const h = Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0, 360);
          setIframeHeight(Math.min(h + 32, 6000));
        }
      } catch {
        // Ignore cross-origin error
      }
    };
    updateHeight();
    setTimeout(updateHeight, 500);
    setTimeout(updateHeight, 1500);
  };

  const handleDisconnect = async () => {
    stopAllRef.current = true;
    setLoadingAll(false);
    setDisconnecting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/gmail/disconnect', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to disconnect Gmail');
      }
      setConnection((prev) => ({
        ...prev,
        connected: false,
        status: 'disconnected',
        tokenExpiresAt: null,
      }));
      setMessages([]);
      setNextPageToken(null);
      setSelectedId(null);
      setSelectedEmail(null);
      setAiTags({});
      setFeedback({ type: 'success', text: 'Gmail account disconnected.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setDisconnecting(false);
    }
  };

  const aiStats = useMemo(() => {
    const counts = {};
    let needsReply = 0;
    let taggedTotal = 0;
    for (const msg of messages) {
      const tag = aiTags[msg.id];
      if (!tag) continue;
      taggedTotal += 1;
      if (tag.needsReply) needsReply += 1;
      counts[tag.category] = (counts[tag.category] || 0) + 1;
    }
    return { counts, needsReply, taggedTotal };
  }, [messages, aiTags]);

  const workCounts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (const item of Object.values(workItemsMap)) {
      if (item.work_status === 'completed') completed += 1;
      else if (item.work_status === 'pending' || item.work_status === 'in_progress') pending += 1;
    }
    return { pending, completed };
  }, [workItemsMap]);

  const displayedMessages = useMemo(() => {
    if (folder === 'work_pending' || folder === 'work_completed') {
      const targetStatuses =
        folder === 'work_completed' ? new Set(['completed']) : new Set(['pending', 'in_progress']);
      const qLower = searchQuery.trim().toLowerCase();

      return Object.values(workItemsMap)
        .filter((item) => targetStatuses.has(item.work_status))
        .filter((item) => {
          if (activeProjectFilter === 'ALL') return true;
          return item.project_label === activeProjectFilter;
        })
        .filter((item) => {
          if (!qLower) return true;
          return (
            String(item.subject || '').toLowerCase().includes(qLower) ||
            String(item.sender_name || '').toLowerCase().includes(qLower) ||
            String(item.sender_email || '').toLowerCase().includes(qLower) ||
            String(item.note || '').toLowerCase().includes(qLower) ||
            String(item.project_label || '').toLowerCase().includes(qLower)
          );
        })
        .map((item) => ({
          id: item.gmail_message_id,
          threadId: item.gmail_thread_id,
          from: item.sender_name
            ? `${item.sender_name} <${item.sender_email || ''}>`
            : item.sender_email || '',
          subject: item.subject || '(No Subject)',
          snippet: item.note ? `Note: ${item.note}` : item.snippet || '',
          date: item.completed_at || item.updated_at,
          internalDate: item.completed_at || item.updated_at,
          unread: false,
        }));
    }

    const baseFiltered = messages.filter((msg) => {
      const workItem = workItemsMap[msg.id];
      if (activeProjectFilter !== 'ALL' && workItem?.project_label !== activeProjectFilter) {
        return false;
      }
      const tag = aiTags[msg.id];
      if (aiPromptActive && tag && !tag.matched) return false;
      if (activeAiCategory === 'ALL') return true;
      if (activeAiCategory === 'NEEDS_REPLY') return Boolean(tag?.needsReply);
      return tag?.category === activeAiCategory;
    });

    if (!groupThreads) {
      return baseFiltered;
    }

    const grouped = [];
    const byThread = new Map();
    for (const msg of baseFiltered) {
      const key = msg.threadId || msg.id;
      if (!byThread.has(key)) {
        const entry = { ...msg, threadCount: 1, threadSenders: [parseFromHeader(msg.from).name] };
        byThread.set(key, entry);
        grouped.push(entry);
      } else {
        const existing = byThread.get(key);
        existing.threadCount += 1;
        if (msg.unread) existing.unread = true;
        const sName = parseFromHeader(msg.from).name;
        if (sName && !existing.threadSenders.includes(sName)) {
          existing.threadSenders.push(sName);
        }
      }
    }
    return grouped;
  }, [
    folder,
    workItemsMap,
    activeProjectFilter,
    searchQuery,
    messages,
    aiTags,
    aiPromptActive,
    activeAiCategory,
    groupThreads,
  ]);

  const selectedIndex = selectedId ? displayedMessages.findIndex((m) => m.id === selectedId) : -1;
  const prevMessage = selectedIndex > 0 ? displayedMessages[selectedIndex - 1] : null;
  const nextMessage =
    selectedIndex >= 0 && selectedIndex < displayedMessages.length - 1
      ? displayedMessages[selectedIndex + 1]
      : null;

  const activeProjectObj = useMemo(() => {
    if (activeProjectFilter === 'ALL') return null;
    return projects.find((p) => p.name === activeProjectFilter) || null;
  }, [projects, activeProjectFilter]);

  const selectedSender = selectedEmail ? parseFromHeader(selectedEmail.from) : null;
  const selectedTone = selectedSender ? getAvatarTone(selectedSender.email || selectedSender.name) : null;
  const selectedAiTag = selectedId ? aiTags[selectedId] : null;
  const rawWorkItem = selectedId ? workItemsMap[selectedId] : null;
  const selectedWorkStatus =
    rawWorkItem?.work_status && rawWorkItem.work_status !== 'ignored'
      ? rawWorkItem.work_status
      : 'none';
  const displayLabels = (selectedEmail?.labelIds || [])
    .map(formatLabelBadge)
    .filter(Boolean)
    .slice(0, 4);

  return (
    <AppShell
      user={user}
      gmailConnected={connection.connected}
      dbConnected={dbConnected}
      searchQuery={searchQuery}
      onSearchChange={handleSearch}
    >
      {/* Top Bar */}
      <div className="gm-header">
        <div className="gm-header-left">
          <h1 className="page-title" style={{ fontSize: '1.35rem' }}>Gmail Mailbox</h1>
          <div className="gm-account-badge">
            <span className={`status-dot ${connection.connected ? 'connected' : 'disconnected'}`} />
            <span>{connection.gmailAddress || 'Not Connected'}</span>
            {connection.connected && connection.connectionType === 'nylas' && (
              <span
                className="badge badge-success"
                style={{ fontSize: '0.68rem', padding: '1px 6px', marginLeft: 4 }}
                title="Connected via Nylas v3 pre-verified Gmail API"
              >
                Nylas
              </span>
            )}
            {connection.connected && connection.connectionType === 'imap_smtp' && (
              <span
                className="badge badge-success"
                style={{ fontSize: '0.68rem', padding: '1px 6px', marginLeft: 4 }}
                title="Connected via encrypted Gmail App Password (IMAP/SMTP)"
              >
                App Password
              </span>
            )}
            {connection.connected && connection.connectionType === 'oauth' && (
              <span
                className="badge badge-info"
                style={{ fontSize: '0.68rem', padding: '1px 6px', marginLeft: 4 }}
                title="Connected via Google OAuth"
              >
                OAuth
              </span>
            )}
            <button
              type="button"
              className="gm-icon-circle"
              onClick={() => setShowConnectionDetails((prev) => !prev)}
              title="Connection details"
              aria-label="Toggle OAuth details"
            >
              <Info size={13} />
            </button>
          </div>
          {geminiConfigured && (
            <span className="badge badge-info" title="Gemini AI Filter & Auto-Reply enabled">
              <Sparkles size={12} />
              <span>{autoSyncing ? 'Auto-Syncing Work...' : 'Gemini AI Ready'}</span>
            </span>
          )}
        </div>

        <div className="toolbar-actions">
          {connection.connected && (
            <>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setComposeOpen(true)}
              >
                <PenSquare size={14} />
                <span>Compose</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const data = await fetchBatch({
                    targetFolder: folder.startsWith('work_') ? 'inbox' : folder,
                    targetQuery: searchQuery,
                    append: false,
                    force: true,
                  });
                  if (data?.messages?.length) {
                    runAutoSync(data.messages);
                  }
                }}
                disabled={loadingList || loadingAll || autoSyncing}
              >
                <RefreshCw size={14} className={loadingList || autoSyncing ? 'spin-icon' : ''} />
                <span>{loadingList || autoSyncing ? 'Syncing...' : 'Refresh'}</span>
              </button>
            </>
          )}
          {nylasConfigured && (
            <a href="/api/auth/nylas?next=/emails" className="btn btn-sm btn-primary">
              <Mail size={14} />
              <span>{connection.connected ? 'Switch via Nylas' : 'Connect via Nylas'}</span>
            </a>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setAppPasswordError('');
              setShowAppPasswordModal(true);
            }}
          >
            <KeyRound size={14} />
            <span>{connection.connected ? 'App Password' : 'Connect with App Password'}</span>
          </button>
          {oauthConfigured && (
            <a href="/api/auth/google?mode=connect&next=/emails" className="btn btn-sm">
              <Mail size={14} />
              <span>{connection.connected ? 'Switch via OAuth' : 'Connect via OAuth'}</span>
            </a>
          )}
          {connection.connected && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              <Link2Off size={14} />
              <span>{disconnecting ? 'Disconnecting...' : 'Disconnect'}</span>
            </button>
          )}
        </div>
      </div>

      {showConnectionDetails && (
        <div className="card gm-details-box">
          <div className="gm-details-grid">
            <div>
              <span className="gm-detail-k">Gmail Address</span>
              <strong>{connection.gmailAddress || '—'}</strong>
            </div>
            <div>
              <span className="gm-detail-k">Storage</span>
              <strong>
                {connection.storageMode === 'database' ? 'Cloud Database (AES-256-GCM)' : 'Encrypted Session Cookie'}
              </strong>
            </div>
            <div>
              <span className="gm-detail-k">Token Expiry</span>
              <strong>{formatDateTime(connection.tokenExpiresAt)}</strong>
            </div>
            <div>
              <span className="gm-detail-k">Last Synced</span>
              <strong>{formatDateTime(connection.lastSyncedAt)}</strong>
            </div>
          </div>
          {connection.scopes?.length > 0 && (
            <div className="gm-scopes">
              <span className="gm-detail-k">Scopes:</span>
              {connection.scopes.map((scope) => (
                <code key={scope}>{scope}</code>
              ))}
            </div>
          )}
        </div>
      )}

      {feedback && (
        <div className={`info-banner ${feedback.type === 'success' ? 'ok' : 'fail'}`} style={{ marginBottom: 14 }}>
          <div className="info-banner-left">
            {feedback.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            <span>{feedback.text}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {needsModifyReconnect && oauthConfigured && (
              <a href="/api/auth/google?mode=connect&next=/emails" className="btn btn-sm btn-primary">
                Reconnect Gmail
              </a>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setFeedback(null);
                setNeedsModifyReconnect(false);
              }}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {!connection.connected ? (
        <div className="card">
          <div className="card-body" style={{ maxWidth: 520, margin: '0 auto', padding: '40px 24px' }}>
            <div style={{ textAlign: 'center', marginBottom: 22 }}>
              <div className="gm-empty-icon" style={{ margin: '0 auto 12px' }}>
                <KeyRound size={24} />
              </div>
              <h2 className="card-title" style={{ marginBottom: 6 }}>
                Connect your Gmail Account
              </h2>
              <p className="page-subtitle" style={{ marginBottom: 0 }}>
                Use a <strong>Gmail App Password</strong> (IMAP/SMTP) — works with any personal{' '}
                <code>@gmail.com</code> account with <strong>zero Google warning popup</strong>.
              </p>
            </div>

            {appPasswordError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: 14 }}>
                <AlertCircle size={16} />
                <span>{appPasswordError}</span>
              </div>
            )}

            {nylasConfigured && (
              <div style={{ marginBottom: 18 }}>
                <a
                  href="/api/auth/nylas?next=/emails"
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.72rem' }}
                >
                  <Mail size={16} />
                  <span>Connect Gmail via Nylas (1-Click, No Warning)</span>
                </a>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    margin: '16px 0 0',
                    color: 'var(--text-muted)',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                  <span>or use Gmail App Password</span>
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                </div>
              </div>
            )}

            <form
              onSubmit={handleConnectAppPassword}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label
                  htmlFor="imap-gmail-address"
                  style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 5 }}
                >
                  Gmail Address
                </label>
                <input
                  id="imap-gmail-address"
                  type="email"
                  required
                  placeholder="yourname@gmail.com"
                  value={appPasswordEmail}
                  onChange={(e) => setAppPasswordEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.62rem 0.85rem',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text)',
                    fontSize: '0.9rem',
                  }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                  <label
                    htmlFor="imap-app-password"
                    style={{ fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    16-Character Google App Password
                  </label>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '0.78rem', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <span>Generate App Password</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                <div style={{ position: 'relative' }}>
                  <input
                    id="imap-app-password"
                    type={showAppPassword ? 'text' : 'password'}
                    required
                    placeholder="abcd efgh ijkl mnop"
                    value={appPasswordValue}
                    onChange={(e) => setAppPasswordValue(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.62rem 2.5rem 0.62rem 0.85rem',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      fontSize: '0.9rem',
                      letterSpacing: showAppPassword ? '0.06em' : '0.12em',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAppPassword((prev) => !prev)}
                    aria-label={showAppPassword ? 'Hide App Password' : 'Show App Password'}
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 2,
                    }}
                  >
                    {showAppPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  padding: '0.6rem 0.8rem',
                  borderRadius: 10,
                  background: 'var(--surface-muted)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent)' }} />
                <div>
                  Enable <strong>2-Step Verification</strong> in your Google Account, create an App
                  Password named <code>ProjectHub</code>, and paste the 16-character code here.
                  Encrypted with AES-256-GCM before storage.
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={connectingAppPassword}
                style={{ width: '100%', justifyContent: 'center', padding: '0.68rem' }}
              >
                {connectingAppPassword ? <Loader2 size={16} className="spin-icon" /> : <KeyRound size={16} />}
                <span>
                  {connectingAppPassword ? 'Verifying & Connecting...' : 'Connect Gmail via App Password'}
                </span>
              </button>
            </form>

            {oauthConfigured && (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    margin: '18px 0 14px',
                    color: 'var(--text-muted)',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                  <span>or connect with Google OAuth</span>
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                </div>
                <div style={{ textAlign: 'center' }}>
                  <a
                    href="/api/auth/google?mode=connect&next=/emails"
                    className="btn"
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    <Mail size={15} />
                    <span>Connect Gmail via Google OAuth</span>
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      ) : selectedId ? (
        /* ==============================================================
           VIEW 2: FULL-WIDTH DEDICATED EMAIL READER + AI AUTO-REPLY
           ============================================================== */
        <div className="card gm-reader-card">
          <div className="gm-reader-nav">
            <div className="gm-reader-nav-left">
              <button type="button" className="btn btn-sm" onClick={handleCloseReader}>
                <ArrowLeft size={15} />
                <span>
                  Back to{' '}
                  {[...GMAIL_FOLDERS, ...WORK_TABS].find((f) => f.id === folder)?.label || 'Inbox'}
                </span>
              </button>

              {selectedIndex >= 0 && (
                <div className="gm-pager">
                  <span className="gm-pager-text">
                    {selectedIndex + 1} of {displayedMessages.length}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => prevMessage && handleOpenEmail(prevMessage.id)}
                    disabled={!prevMessage || loadingEmail}
                    title="Newer email"
                    aria-label="Previous email"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => nextMessage && handleOpenEmail(nextMessage.id)}
                    disabled={!nextMessage || loadingEmail}
                    title="Older email"
                    aria-label="Next email"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>

            <div className="gm-reader-nav-right">
              {selectedEmail && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleOpenCreateTaskFromEmail(selectedEmail)}
                >
                  <CheckSquare size={14} />
                  <span>Create Task</span>
                </button>
              )}

              {geminiConfigured && selectedEmail && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    if (!replyOpen && !draftBody) {
                      handleGenerateAiReply();
                    } else {
                      setReplyOpen((prev) => !prev);
                    }
                  }}
                  disabled={generatingReply}
                >
                  <Sparkles size={14} />
                  <span>{generatingReply ? 'Drafting...' : replyOpen ? 'Hide AI Reply' : 'AI Auto-Reply'}</span>
                </button>
              )}

              {selectedEmail?.bodyHtml && selectedEmail?.bodyText ? (
                <div className="gm-segmented">
                  <button
                    type="button"
                    className={`gm-seg-btn ${viewMode === 'html' ? 'active' : ''}`}
                    onClick={() => setViewMode('html')}
                  >
                    HTML
                  </button>
                  <button
                    type="button"
                    className={`gm-seg-btn ${viewMode === 'text' ? 'active' : ''}`}
                    onClick={() => setViewMode('text')}
                  >
                    Plain Text
                  </button>
                </div>
              ) : null}

              {selectedEmail?.id && (
                <a
                  href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(selectedEmail.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                >
                  <ExternalLink size={14} />
                  <span>Open in Gmail</span>
                </a>
              )}
            </div>
          </div>

          {loadingEmail ? (
            <div className="gm-reader-skeleton">
              <div className="gm-skel-line title" />
              <div className="gm-skel-line med" />
              <div className="gm-skel-box" />
            </div>
          ) : emailError ? (
            <div className="gm-empty" style={{ color: 'var(--danger)' }}>
              <AlertCircle size={24} />
              <strong>Could not open email</strong>
              <p>{emailError}</p>
            </div>
          ) : selectedEmail ? (
            <div className="gm-reader-sheet">
              <div className="gm-reader-head">
                <div className="gm-reader-subject-row">
                  <h2 className="gm-reader-subject">{selectedEmail.subject}</h2>
                  <div className="gm-label-row">
                    {selectedAiTag && (
                      <span className={`badge ${getCategoryBadgeClass(selectedAiTag.category)}`}>
                        <Sparkles size={11} />
                        {selectedAiTag.category}
                      </span>
                    )}
                    {displayLabels.map((lbl) => (
                      <span key={lbl} className="badge badge-neutral">
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="gm-sender-strip">
                  <div className="gm-sender-left">
                    <div
                      className="gm-avatar lg"
                      style={
                        selectedTone
                          ? { backgroundColor: selectedTone.bg, color: selectedTone.fg }
                          : undefined
                      }
                    >
                      {getSenderInitials(selectedSender?.name)}
                    </div>
                    <div className="gm-sender-meta">
                      <div className="gm-sender-name-line">
                        <strong>{selectedSender?.name}</strong>
                        {selectedSender?.email && selectedSender.email !== selectedSender.name ? (
                          <span className="gm-dim">&lt;{selectedSender.email}&gt;</span>
                        ) : null}
                      </div>

                      <div className="gm-recipients-summary">
                        <span>to {selectedEmail.to || 'me'}</span>
                        {selectedEmail.cc ? (
                          <button
                            type="button"
                            className="gm-recipients-toggle"
                            onClick={() => setShowFullRecipients((prev) => !prev)}
                          >
                            <span>{showFullRecipients ? 'Hide Cc' : 'Show Cc'}</span>
                            {showFullRecipients ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                        ) : null}
                      </div>

                      {showFullRecipients && selectedEmail.cc ? (
                        <div className="gm-cc-expanded">
                          <strong>Cc:</strong> {selectedEmail.cc}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="gm-date-chip">
                    {selectedEmail.internalDate
                      ? formatDateTime(selectedEmail.internalDate)
                      : selectedEmail.date || '—'}
                  </div>
                </div>

                {/* Coordinator Work Status Bar */}
                <div className="gm-work-bar">
                  <div className="gm-work-bar-left">
                    <span className="gm-work-bar-label">Work Status:</span>
                    <div className="gm-work-pills">
                      <button
                        type="button"
                        className={`gm-work-pill pending ${selectedWorkStatus === 'pending' ? 'active' : ''}`}
                        disabled={savingWorkId === selectedEmail.id}
                        onClick={() => handleUpdateWorkStatus(selectedEmail, 'pending', workNoteDraft)}
                      >
                        <Clock size={13} />
                        <span>Pending Work</span>
                      </button>
                      <button
                        type="button"
                        className={`gm-work-pill progress ${selectedWorkStatus === 'in_progress' ? 'active' : ''}`}
                        disabled={savingWorkId === selectedEmail.id}
                        onClick={() => handleUpdateWorkStatus(selectedEmail, 'in_progress', workNoteDraft)}
                      >
                        <Loader2 size={13} />
                        <span>In Progress</span>
                      </button>
                      <button
                        type="button"
                        className={`gm-work-pill completed ${selectedWorkStatus === 'completed' ? 'active' : ''}`}
                        disabled={savingWorkId === selectedEmail.id}
                        onClick={() => handleUpdateWorkStatus(selectedEmail, 'completed', workNoteDraft)}
                      >
                        <CheckCircle2 size={13} />
                        <span>Completed</span>
                      </button>
                      {selectedWorkStatus !== 'none' && (
                        <button
                          type="button"
                          className="gm-work-pill clear"
                          disabled={savingWorkId === selectedEmail.id}
                          onClick={() => handleUpdateWorkStatus(selectedEmail, 'none')}
                        >
                          <X size={13} />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <form
                    className="gm-work-note-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const nextStatus =
                        selectedWorkStatus === 'none' ? 'pending' : selectedWorkStatus;
                      handleUpdateWorkStatus(selectedEmail, nextStatus, workNoteDraft);
                    }}
                  >
                    <input
                      type="text"
                      className="gm-work-note-input"
                      placeholder="Add coordinator note (e.g. Waiting for client sign-off)..."
                      value={workNoteDraft}
                      onChange={(e) => setWorkNoteDraft(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="btn btn-sm"
                      disabled={savingWorkId === selectedEmail.id}
                    >
                      Save Note
                    </button>
                  </form>
                </div>

                {selectedEmail.attachments?.length > 0 && (
                  <div className="gm-attachments">
                    <span className="gm-attachments-label">
                      <Paperclip size={14} />
                      {selectedEmail.attachments.length} Attachment
                      {selectedEmail.attachments.length > 1 ? 's' : ''}
                    </span>
                    <div className="gm-attachments-grid">
                      {selectedEmail.attachments.map((att) => {
                        const baseUrl = `/api/gmail/messages/${encodeURIComponent(
                          selectedEmail.id
                        )}/attachments/${encodeURIComponent(
                          att.attachmentId
                        )}?filename=${encodeURIComponent(
                          att.filename
                        )}&mimeType=${encodeURIComponent(att.mimeType)}`;
                        const isPreviewable =
                          /^image\//i.test(att.mimeType) ||
                          /pdf$/i.test(att.mimeType) ||
                          /\.(png|jpe?g|gif|webp|pdf)$/i.test(att.filename);
                        return (
                          <div key={att.attachmentId} className="gm-attachment-pill">
                            {isPreviewable ? (
                              <button
                                type="button"
                                className="gm-att-action-btn"
                                onClick={() =>
                                  setPreviewAttachment({
                                    url: `${baseUrl}&inline=1`,
                                    downloadUrl: baseUrl,
                                    filename: att.filename,
                                    mimeType: att.mimeType,
                                  })
                                }
                                title="Preview file"
                              >
                                <Eye size={14} />
                                <span>{att.filename}</span>
                                <small>({formatBytes(att.size)})</small>
                              </button>
                            ) : (
                              <a
                                href={baseUrl}
                                className="gm-att-action-btn"
                                download={att.filename}
                                title="Download file"
                              >
                                <Download size={14} />
                                <span>{att.filename}</span>
                                <small>({formatBytes(att.size)})</small>
                              </a>
                            )}
                            <a
                              href={baseUrl}
                              download={att.filename}
                              className="gm-att-dl-icon"
                              title={`Download ${att.filename}`}
                              aria-label={`Download ${att.filename}`}
                            >
                              <Download size={13} />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* AI Auto-Reply Composer */}
              {replyOpen && (
                <form ref={replyPanelRef} className="gm-reply-box" onSubmit={handleSendReply}>
                  <div className="gm-reply-head">
                    <div className="gm-reply-title">
                      <Sparkles size={16} />
                      <span>Gemini AI Auto-Reply Composer</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setReplyOpen(false)}
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {draftNoReplyWarning && (
                    <div className="auth-alert auth-alert-warn" style={{ marginBottom: 12 }}>
                      <AlertCircle size={16} />
                      <div>
                        <strong>No-Reply Sender Detected:</strong> This looks like an automated{' '}
                        <code>no-reply</code> address. Double-check before sending.
                      </div>
                    </div>
                  )}

                  <div className="gm-reply-controls">
                    <div className="gm-tone-pills">
                      {REPLY_TONES.map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          className={`gm-tone-pill ${replyTone === tone ? 'active' : ''}`}
                          onClick={() => setReplyTone(tone)}
                        >
                          {tone}
                        </button>
                      ))}
                    </div>

                    <div className="gm-reply-prompt-row">
                      <input
                        type="text"
                        className="gm-reply-input"
                        placeholder="Optional instruction (e.g. Tell them we will deliver by Friday)..."
                        value={replyInstructions}
                        onChange={(e) => setReplyInstructions(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={handleGenerateAiReply}
                        disabled={generatingReply}
                      >
                        {generatingReply ? (
                          <Loader2 size={14} className="spin-icon" />
                        ) : (
                          <Sparkles size={14} />
                        )}
                        <span>{generatingReply ? 'Generating...' : 'Regenerate Draft'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="gm-reply-fields">
                    <div className="gm-reply-field-row">
                      <span className="gm-reply-field-label">To:</span>
                      <span className="gm-reply-field-value">
                        {selectedEmail.replyTo || selectedEmail.from}
                      </span>
                    </div>
                    <div className="gm-reply-field-row">
                      <label htmlFor="ai-reply-subject" className="gm-reply-field-label">
                        Subject:
                      </label>
                      <input
                        id="ai-reply-subject"
                        type="text"
                        className="gm-reply-subject-input"
                        value={draftSubject}
                        onChange={(e) => setDraftSubject(e.target.value)}
                      />
                    </div>
                    <textarea
                      className="gm-reply-textarea"
                      rows={7}
                      placeholder={
                        generatingReply
                          ? 'Gemini is drafting your reply...'
                          : 'AI reply draft will appear here (editable — you can also paste images here)...'
                      }
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      onPaste={(e) => {
                        const items = Array.from(e.clipboardData?.items || []);
                        for (const item of items) {
                          if (item.type.startsWith('image/')) {
                            const file = item.getAsFile();
                            if (!file) continue;
                            const reader = new FileReader();
                            reader.onload = () => {
                              const base64 = String(reader.result || '').split(',')[1] || '';
                              if (base64) {
                                setReplyAttachments((prev) => [
                                  ...prev,
                                  { name: file.name || `pasted-${Date.now()}.png`, type: file.type, base64 },
                                ]);
                              }
                            };
                            reader.readAsDataURL(file);
                          }
                        }
                      }}
                    />
                    {replyAttachments.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.5rem' }}>
                        {replyAttachments.map((att, i) => (
                          <span key={`${att.name}-${i}`} className="badge badge-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span>{att.name}</span>
                            <button
                              type="button"
                              onClick={() => setReplyAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="gm-reply-actions">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={sendingReply || generatingReply || !draftBody.trim()}
                    >
                      <Send size={15} />
                      <span>{sendingReply ? 'Sending...' : 'Send Reply via Gmail'}</span>
                    </button>
                    <label className="btn btn-secondary" style={{ cursor: 'pointer', margin: 0 }}>
                      <span>Attach File / Image</span>
                      <input
                        type="file"
                        multiple
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          e.target.value = '';
                          for (const file of files) {
                            const reader = new FileReader();
                            reader.onload = () => {
                              const base64 = String(reader.result || '').split(',')[1] || '';
                              if (base64) {
                                setReplyAttachments((prev) => [
                                  ...prev,
                                  { name: file.name, type: file.type || 'application/octet-stream', base64 },
                                ]);
                              }
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setReplyOpen(false)}
                      disabled={sendingReply}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {threadMessages.length > 1 && (
                <div className="gm-thread-history">
                  <div className="gm-thread-history-title">
                    <Layers size={14} />
                    <span>Conversation Thread ({threadMessages.length} messages)</span>
                  </div>
                  <div className="gm-thread-items">
                    {threadMessages.slice(0, -1).map((tm) => (
                      <details key={tm.id} className="gm-thread-msg">
                        <summary className="gm-thread-summary">
                          <strong>{parseFromHeader(tm.from).name}</strong>
                          <span className="gm-thread-snippet"> — {tm.snippet}</span>
                          <span className="gm-thread-date">
                            {formatShortDate(tm.internalDate, tm.date)}
                          </span>
                        </summary>
                        <div className="gm-thread-body">
                          {tm.bodyText ? (
                            <pre className="gm-text-frame">{tm.bodyText}</pre>
                          ) : (
                            <p>{tm.snippet}</p>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              <div className="gm-reader-content">
                {viewMode === 'html' && selectedEmail.bodyHtml ? (
                  <iframe
                    ref={iframeRef}
                    title={selectedEmail.subject || 'Email Body'}
                    srcDoc={buildEmailHtmlSrcDoc(selectedEmail.bodyHtml)}
                    sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin"
                    onLoad={handleIframeLoad}
                    className="gm-html-frame"
                    style={{ height: `${iframeHeight}px` }}
                  />
                ) : selectedEmail.bodyText ? (
                  <pre className="gm-text-frame">{selectedEmail.bodyText}</pre>
                ) : (
                  <p className="gm-text-frame">
                    {selectedEmail.snippet || 'This email has no readable text body.'}
                  </p>
                )}
              </div>

              {geminiConfigured && !replyOpen && (
                <div className="gm-reader-bottom-bar">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleGenerateAiReply}
                    disabled={generatingReply}
                  >
                    <Reply size={16} />
                    <span>{generatingReply ? 'Drafting AI Reply...' : 'Draft AI Auto-Reply with Gemini'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        /* ==============================================================
           VIEW 1: FULL-WIDTH GMAIL LIST + GEMINI AI FILTER
           ============================================================== */
        <div className="card gm-list-card">
          <div className="gm-toolbar">
            <div className="gm-folder-tabs" role="tablist" aria-label="Mail folders">
              {GMAIL_FOLDERS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={folder === item.id}
                    className={`gm-folder-tab ${folder === item.id ? 'active' : ''}`}
                    onClick={() => handleFolderChange(item.id)}
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <span className="gm-tab-divider" aria-hidden="true" />

              {WORK_TABS.map((item) => {
                const Icon = item.icon;
                const count =
                  item.id === 'work_pending' ? workCounts.pending : workCounts.completed;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={folder === item.id}
                    className={`gm-folder-tab work-tab ${folder === item.id ? 'active' : ''}`}
                    onClick={() => handleFolderChange(item.id)}
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                    <span className="gm-tab-count">{count}</span>
                  </button>
                );
              })}

              <span className="gm-tab-divider" aria-hidden="true" />

              {PM_WORKSPACE_LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  className="gm-folder-tab"
                  style={{ textDecoration: 'none' }}
                >
                  <span>{link.label}</span>
                </a>
              ))}
            </div>

            <form className="gm-search-form" onSubmit={handleSearchSubmit}>
              <div className="gm-search-wrap">
                <Search size={15} />
                <input
                  type="search"
                  className="gm-search-input"
                  placeholder="Search Gmail (sender, subject)..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value === '') {
                      handleSearch('');
                    }
                  }}
                />
              </div>
              <button type="submit" className="btn btn-sm" disabled={loadingList}>
                Search
              </button>
            </form>

            <div className="gm-count-controls">
              <button
                type="button"
                className={`btn btn-sm ${groupThreads ? 'btn-primary' : ''}`}
                onClick={() => setGroupThreads((prev) => !prev)}
                title="Group replies in the same conversation"
              >
                <Layers size={13} />
                <span>{groupThreads ? 'Threads: ON' : 'Threads: OFF'}</span>
              </button>

              <span className="gm-count-text">
                <strong>{displayedMessages.length}</strong>
                {displayedMessages.length !== messages.length ? ` of ${messages.length}` : ''}
                {resultEstimate > messages.length ? ` (~${resultEstimate})` : ''} emails
              </span>

              {nextPageToken && !loadingAll && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      fetchBatch({
                        targetFolder: folder,
                        targetQuery: searchQuery,
                        pageToken: nextPageToken,
                        append: true,
                      })
                    }
                    disabled={loadingMore || loadingList}
                  >
                    {loadingMore ? 'Loading...' : '+25 More'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleLoadAll}
                    disabled={loadingMore || loadingList}
                  >
                    Load All
                  </button>
                </>
              )}

              {loadingAll && (
                <button type="button" className="btn btn-sm" onClick={handleStopLoadAll}>
                  <Square size={12} />
                  <span>Stop ({messages.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Gemini AI Smart Filter Strip */}
          {geminiConfigured && !folder.startsWith('work_') && messages.length > 0 && (
            <div className="gm-ai-bar">
              <div className="gm-ai-controls">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => handleRunAiFilter('')}
                  disabled={aiFiltering || loadingList}
                >
                  {aiFiltering ? (
                    <Loader2 size={14} className="spin-icon" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  <span>{aiFiltering ? 'Analyzing with Gemini...' : 'AI Categorize & Filter'}</span>
                </button>

                <form
                  className="gm-ai-prompt-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRunAiFilter(aiPrompt);
                  }}
                >
                  <input
                    type="text"
                    className="gm-ai-prompt-input"
                    placeholder="Ask Gemini to filter (e.g. client emails needing reply, invoices)..."
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-sm"
                    disabled={aiFiltering || !aiPrompt.trim()}
                  >
                    AI Filter
                  </button>
                  {(aiPromptActive || activeAiCategory !== 'ALL') && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleClearAiFilter}
                    >
                      Clear
                    </button>
                  )}
                </form>
              </div>

              {aiStats.taggedTotal > 0 && (
                <div className="gm-ai-chips">
                  <button
                    type="button"
                    className={`gm-ai-chip ${activeAiCategory === 'ALL' ? 'active' : ''}`}
                    onClick={() => setActiveAiCategory('ALL')}
                  >
                    All ({messages.length})
                  </button>
                  <button
                    type="button"
                    className={`gm-ai-chip ${activeAiCategory === 'NEEDS_REPLY' ? 'active' : ''}`}
                    onClick={() => setActiveAiCategory('NEEDS_REPLY')}
                  >
                    Needs Reply ({aiStats.needsReply})
                  </button>
                  {Object.entries(aiStats.counts).map(([cat, cnt]) => (
                    <button
                      key={cat}
                      type="button"
                      className={`gm-ai-chip ${activeAiCategory === cat ? 'active' : ''}`}
                      onClick={() => setActiveAiCategory(cat)}
                    >
                      {cat} ({cnt})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {loadingList && messages.length === 0 ? (
            <div className="gm-skel-list" aria-label="Loading emails">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="gm-skel-row">
                  <div className="gm-skel-avatar" />
                  <div className="gm-skel-line sender" />
                  <div className="gm-skel-line subj" />
                  <div className="gm-skel-line dt" />
                </div>
              ))}
            </div>
          ) : displayedMessages.length === 0 ? (
            <div className="gm-empty">
              <div className="gm-empty-icon">
                <Mail size={24} />
              </div>
              <strong>No matching emails</strong>
              <p>Try clearing the AI filter, switching folders, or adjusting your search.</p>
            </div>
          ) : (
            <div className="gm-rows" role="list">
              {displayedMessages.map((msg) => {
                const sender = parseFromHeader(msg.from);
                const tone = getAvatarTone(sender.email || sender.name);
                const aiTag = aiTags[msg.id];
                const rawItem = workItemsMap[msg.id];
                const workItem = rawItem && rawItem.work_status !== 'ignored' ? rawItem : null;
                const projectLabel = rawItem?.project_label || null;
                const workBadge = getWorkBadgeMeta(workItem?.work_status);
                const slaBadge = getFollowUpSlaBadge(msg, workItem);
                const isCompleted = workItem?.work_status === 'completed';

                return (
                  <div
                    key={msg.id}
                    role="listitem"
                    tabIndex={0}
                    className={`gm-row ${msg.unread ? 'unread' : ''}`}
                    onClick={() => handleOpenEmail(msg.id, msg.threadId)}
                    onContextMenu={(e) => handleRowContextMenu(e, msg)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenEmail(msg.id, msg.threadId);
                      }
                    }}
                  >
                    <div className="gm-row-sender-col">
                      <div
                        className="gm-avatar sm"
                        style={{ backgroundColor: tone.bg, color: tone.fg }}
                        aria-hidden="true"
                      >
                        {getSenderInitials(sender.name)}
                      </div>
                      {msg.unread ? <span className="gm-dot" aria-label="Unread" /> : null}
                      <span className="gm-row-sender-name">
                        {msg.threadSenders && msg.threadSenders.length > 1
                          ? msg.threadSenders.slice(0, 2).join(', ')
                          : sender.name}
                      </span>
                      {msg.threadCount > 1 ? (
                        <span className="gm-thread-count">{msg.threadCount}</span>
                      ) : null}
                    </div>

                    <div className="gm-row-main-col">
                      {projectLabel ? (
                        <span className="badge badge-info gm-row-ai-badge">
                          <Tag size={10} />
                          {projectLabel}
                        </span>
                      ) : null}
                      {workBadge ? (
                        <span className={`badge ${workBadge.cls} gm-row-ai-badge`}>
                          {workBadge.label}
                        </span>
                      ) : null}
                      {slaBadge ? (
                        <span className={`badge ${slaBadge.cls} gm-row-ai-badge`}>
                          {slaBadge.label}
                        </span>
                      ) : null}
                      {aiTag ? (
                        <span
                          className={`badge ${getCategoryBadgeClass(aiTag.category)} gm-row-ai-badge`}
                          title={aiTag.summary}
                        >
                          {aiTag.category}
                        </span>
                      ) : null}
                      {aiTag?.needsReply ? (
                        <span className="badge badge-warning gm-row-ai-badge">Reply</span>
                      ) : null}
                      <span className="gm-row-subject">{msg.subject || '(No Subject)'}</span>
                      {msg.snippet ? (
                        <span className="gm-row-snippet"> — {msg.snippet}</span>
                      ) : null}
                    </div>

                    <div className="gm-row-actions-col" onClick={(e) => e.stopPropagation()}>
                      {!workItem ? (
                        <button
                          type="button"
                          className="gm-row-quick-btn"
                          title="Mark as Pending Work"
                          disabled={savingWorkId === msg.id}
                          onClick={() => handleUpdateWorkStatus(msg, 'pending')}
                        >
                          <Clock size={12} />
                          <span>Pending</span>
                        </button>
                      ) : !isCompleted ? (
                        <button
                          type="button"
                          className="gm-row-quick-btn complete"
                          title="Mark as Completed"
                          disabled={savingWorkId === msg.id}
                          onClick={() => handleUpdateWorkStatus(msg, 'completed')}
                        >
                          <Check size={12} />
                          <span>Complete</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="gm-row-quick-btn"
                          title="Reopen as Pending Work"
                          disabled={savingWorkId === msg.id}
                          onClick={() => handleUpdateWorkStatus(msg, 'pending')}
                        >
                          <Clock size={12} />
                          <span>Reopen</span>
                        </button>
                      )}
                      <span className="gm-row-date-col">
                        {formatShortDate(msg.internalDate, msg.date)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {nextPageToken && !folder.startsWith('work_') && (
            <div className="gm-footer">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  fetchBatch({
                    targetFolder: folder,
                    targetQuery: searchQuery,
                    pageToken: nextPageToken,
                    append: true,
                  })
                }
                disabled={loadingMore || loadingAll}
              >
                {loadingMore ? 'Loading next 50...' : 'Load Next 50 Emails'}
              </button>
              {!loadingAll && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={handleLoadAll}
                  disabled={loadingMore}
                >
                  Load All Remaining Emails
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          className="gm-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="gm-context-item"
            onClick={() =>
              handleGmailRowAction(
                contextMenu.msg,
                contextMenu.msg.unread ? 'mark_read' : 'mark_unread'
              )
            }
          >
            {contextMenu.msg.unread ? <Eye size={15} /> : <MailOpen size={15} />}
            <span>{contextMenu.msg.unread ? 'Mark as Read' : 'Mark as Unread'}</span>
          </button>

          <div
            className={`gm-context-group ${
              typeof window !== 'undefined' && contextMenu.x > window.innerWidth - 460
                ? 'flip-left'
                : ''
            }`}
            onMouseEnter={() => {
              setShowMoveSubmenu(true);
              if (projects.length === 0) fetchProjects();
            }}
            onMouseLeave={() => setShowMoveSubmenu(false)}
          >
            <button
              type="button"
              className="gm-context-item"
              onClick={() => setShowMoveSubmenu((prev) => !prev)}
            >
              <FolderInput size={15} />
              <span>Move to Project</span>
              <ChevronRight size={14} style={{ marginLeft: 'auto' }} />
            </button>

            {showMoveSubmenu && (
              <div className="gm-context-submenu">
                {projects.length === 0 ? (
                  <div className="gm-context-empty">No projects yet</div>
                ) : (
                  projects.map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      className="gm-context-item"
                      onClick={() => handleAssignProjectLabel(contextMenu.msg, proj.name)}
                    >
                      <Tag size={13} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {proj.name}
                      </span>
                    </button>
                  ))
                )}
                {workItemsMap[contextMenu.msg.id]?.project_label ? (
                  <button
                    type="button"
                    className="gm-context-item"
                    onClick={() => handleAssignProjectLabel(contextMenu.msg, null)}
                  >
                    <X size={13} />
                    <span>Remove Project Label</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>

          <button
            type="button"
            className="gm-context-item"
            onClick={() => handleOpenCreateTaskFromEmail(contextMenu.msg)}
          >
            <CheckSquare size={15} />
            <span>Create Task from Email</span>
          </button>

          <button
            type="button"
            className="gm-context-item"
            onClick={() => {
              const target = contextMenu.msg;
              setContextMenu(null);
              openCreateProjectModal(target);
            }}
          >
            <FolderPlus size={15} />
            <span>Create Project Label</span>
          </button>

          <div className="gm-context-divider" />

          <button
            type="button"
            className="gm-context-item danger"
            onClick={() => handleGmailRowAction(contextMenu.msg, 'trash')}
          >
            <Trash2 size={15} />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Create Project Label Modal */}
      {projectModalMsg && (
        <div
          className="gm-modal-backdrop"
          onClick={() => !creatingProject && setProjectModalMsg(null)}
        >
          <form
            className="gm-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateProjectLabel}
          >
            <div className="gm-modal-head">
              <h3>Create Project Label</h3>
              <button
                type="button"
                className="gm-icon-circle"
                onClick={() => setProjectModalMsg(null)}
                aria-label="Close modal"
              >
                <X size={15} />
              </button>
            </div>
            <p className="gm-modal-sub">
              {projectModalMsg !== 'standalone'
                ? 'Create a new project label and assign this email to it.'
                : 'Create a new project label to organize emails in your mailbox.'}
            </p>
            <div className="gm-modal-fields">
              <label className="gm-modal-label">
                <span>Project Label Name *</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  placeholder="e.g. Divinus Care, Kundu Infracom, CEEBEE..."
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  autoFocus
                  required
                />
              </label>
            </div>
            <div className="gm-modal-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setProjectModalMsg(null)}
                disabled={creatingProject}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={creatingProject || !newProjectName.trim()}
              >
                {creatingProject ? 'Saving...' : 'Create Project Label'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Compose New Email Modal */}
      {composeOpen && (
        <div className="gm-modal-backdrop" onClick={() => !sendingCompose && setComposeOpen(false)}>
          <form
            className="gm-modal"
            style={{ maxWidth: 780, width: '92vw' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSendCompose}
          >
            <div className="gm-modal-head">
              <h3>Compose New Email</h3>
              <button type="button" className="gm-icon-circle" onClick={() => setComposeOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="gm-modal-fields" style={{ marginTop: 10 }}>
              <label className="gm-modal-label">
                <span>Quick Template</span>
                <select
                  className="gm-modal-input"
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = COMPOSE_TEMPLATES.find((t) => t.id === e.target.value);
                    if (tpl) {
                      setComposeSubject(tpl.subject);
                      setComposeBody(tpl.body);
                    }
                  }}
                >
                  <option value="">Choose a coordinator template (optional)...</option>
                  {COMPOSE_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="gm-modal-label">
                <span>To *</span>
                <input
                  type="email"
                  className="gm-modal-input"
                  placeholder="client@company.com"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  autoFocus
                  required
                />
              </label>

              <label className="gm-modal-label">
                <span>Subject *</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  placeholder="Subject..."
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  required
                />
              </label>

              <label className="gm-modal-label">
                <span>Message *</span>
                <textarea
                  className="gm-reply-textarea"
                  rows={13}
                  style={{ minHeight: 260 }}
                  placeholder="Write your email..."
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  required
                />
              </label>
            </div>

            <div className="gm-modal-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setComposeOpen(false)}
                disabled={sendingCompose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={sendingCompose || !composeTo.trim() || !composeBody.trim()}
              >
                <Send size={14} />
                <span>{sendingCompose ? 'Sending...' : 'Send Email'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Task from Email Modal */}
      {taskModalOpen && (
        <div className="gm-modal-backdrop" onClick={() => !savingTask && setTaskModalOpen(false)}>
          <form
            className="gm-modal"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveExtractedTask}
          >
            <div className="gm-modal-head">
              <h3>
                Create Task from Email {extractingTask ? '(Gemini AI extracting...)' : ''}
              </h3>
              <button type="button" className="gm-icon-circle" onClick={() => setTaskModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="gm-modal-fields" style={{ marginTop: 10 }}>
              <label className="gm-modal-label">
                <span>Task Title *</span>
                <input
                  type="text"
                  className="gm-modal-input"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
              </label>

              {projects.length > 0 ? (
                <label className="gm-modal-label">
                  <span>Project *</span>
                  <select
                    className="gm-modal-input"
                    value={taskForm.projectId}
                    onChange={(e) => setTaskForm((f) => ({ ...f, projectId: e.target.value }))}
                    required={!taskForm.projectName}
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
                  <span>Project Name *</span>
                  <input
                    type="text"
                    className="gm-modal-input"
                    placeholder="Enter project name..."
                    value={taskForm.projectName}
                    onChange={(e) => setTaskForm((f) => ({ ...f, projectName: e.target.value }))}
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
                    value={taskForm.assignedTo}
                    onChange={(e) => setTaskForm((f) => ({ ...f, assignedTo: e.target.value }))}
                  />
                </label>
                <label className="gm-modal-label">
                  <span>Due Date</span>
                  <input
                    type="date"
                    className="gm-modal-input"
                    value={taskForm.dueDate}
                    onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
                  />
                </label>
              </div>

              <label className="gm-modal-label">
                <span>Priority</span>
                <select
                  className="gm-modal-input"
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </label>

              <label className="gm-modal-label">
                <span>Description</span>
                <textarea
                  className="gm-reply-textarea"
                  rows={3}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
                />
              </label>
            </div>
            <div className="gm-modal-actions">
              <button type="button" className="btn btn-sm" onClick={() => setTaskModalOpen(false)} disabled={savingTask}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={savingTask || !taskForm.title.trim()}>
                {savingTask ? 'Saving...' : 'Save Task'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Attachment Preview Modal (JPG / PNG / PDF) */}
      {previewAttachment && (
        <div className="gm-modal-backdrop" onClick={() => setPreviewAttachment(null)}>
          <div
            className="gm-modal"
            style={{ maxWidth: 860, width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gm-modal-head" style={{ marginBottom: 12 }}>
              <h3 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {previewAttachment.filename}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <a
                  href={previewAttachment.downloadUrl}
                  download={previewAttachment.filename}
                  className="btn btn-sm btn-primary"
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  className="gm-icon-circle"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="Close preview"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
            <div style={{ flex: 1, overflow: 'auto', textAlign: 'center' }}>
              {/pdf$/i.test(previewAttachment.mimeType) || /\.pdf$/i.test(previewAttachment.filename) ? (
                <iframe
                  src={previewAttachment.url}
                  title={previewAttachment.filename}
                  style={{ width: '100%', height: '72vh', border: '1px solid var(--border-color)', borderRadius: 8 }}
                />
              ) : (
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.filename}
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: 8 }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {showAppPasswordModal && (
        <div
          className="modal-backdrop"
          onClick={() => !connectingAppPassword && setShowAppPasswordModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Connect Gmail via App Password"
        >
          <div
            className="modal-card"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gm-reply-header">
              <div className="gm-reply-title">
                <KeyRound size={16} />
                <span>Connect Gmail via App Password</span>
              </div>
              <button
                type="button"
                className="gm-icon-circle"
                onClick={() => setShowAppPasswordModal(false)}
                aria-label="Close modal"
                disabled={connectingAppPassword}
              >
                <X size={15} />
              </button>
            </div>

            {appPasswordError && (
              <div className="alert-banner alert-danger" style={{ marginBottom: 12 }}>
                <AlertCircle size={15} />
                <span>{appPasswordError}</span>
              </div>
            )}

            {nylasConfigured && (
              <div style={{ marginBottom: 18 }}>
                <a
                  href="/api/auth/nylas?next=/emails"
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.72rem' }}
                >
                  <Mail size={16} />
                  <span>Connect Gmail via Nylas (1-Click, No Warning)</span>
                </a>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    margin: '16px 0 0',
                    color: 'var(--text-muted)',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                  <span>or use Gmail App Password</span>
                  <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                </div>
              </div>
            )}

            <form
              onSubmit={handleConnectAppPassword}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label
                  htmlFor="modal-imap-email"
                  style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 5 }}
                >
                  Gmail Address
                </label>
                <input
                  id="modal-imap-email"
                  type="email"
                  required
                  placeholder="yourname@gmail.com"
                  value={appPasswordEmail}
                  onChange={(e) => setAppPasswordEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.8rem',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <label htmlFor="modal-imap-pass" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                    16-Character Google App Password
                  </label>
                  <a
                    href="https://myaccount.google.com/apppasswords"
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '0.76rem', color: 'var(--accent)' }}
                  >
                    Get App Password ↗
                  </a>
                </div>
                <input
                  id="modal-imap-pass"
                  type={showAppPassword ? 'text' : 'password'}
                  required
                  placeholder="abcd efgh ijkl mnop"
                  value={appPasswordValue}
                  onChange={(e) => setAppPasswordValue(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.8rem',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowAppPasswordModal(false)}
                  disabled={connectingAppPassword}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-sm btn-primary" disabled={connectingAppPassword}>
                  {connectingAppPassword ? 'Verifying...' : 'Verify & Connect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
