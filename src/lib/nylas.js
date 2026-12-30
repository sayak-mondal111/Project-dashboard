const DEFAULT_NYLAS_API_URI = 'https://api.us.nylas.com';

const SYSTEM_FOLDERS = new Set([
  'inbox',
  'sent',
  'drafts',
  'trash',
  'spam',
  'junk',
  'all',
  'all mail',
  'important',
  'starred',
  'category_personal',
  'category_social',
  'category_promotions',
  'category_updates',
  'category_forums',
  'unread',
]);

export function getNylasConfig(requestOrigin = '') {
  const apiKey = process.env.NYLAS_API_KEY?.trim() || '';
  const clientId = process.env.NYLAS_CLIENT_ID?.trim() || '';
  const apiUri = (process.env.NYLAS_API_URI?.trim() || DEFAULT_NYLAS_API_URI).replace(/\/+$/, '');
  const configuredRedirect = process.env.NYLAS_REDIRECT_URI?.trim() || '';
  const fallbackRedirect = requestOrigin ? `${requestOrigin}/api/auth/nylas/callback` : '';
  const redirectUri = configuredRedirect || fallbackRedirect;

  return {
    configured: Boolean(apiKey && clientId && redirectUri),
    apiKey,
    clientId,
    apiUri,
    redirectUri,
  };
}

export function isNylasMessageId(id = '') {
  return String(id || '').startsWith('nylas:');
}

export function isNylasThreadId(id = '') {
  return String(id || '').startsWith('nylast:');
}

function encodeNylasMessageId(rawId) {
  const s = String(rawId || '');
  return s.startsWith('nylas:') ? s : `nylas:${s}`;
}

function decodeNylasMessageId(id) {
  const s = String(id || '');
  return s.startsWith('nylas:') ? s.slice(6) : s;
}

function encodeNylasThreadId(rawId) {
  if (!rawId) return null;
  const s = String(rawId);
  return s.startsWith('nylast:') ? s : `nylast:${s}`;
}

function decodeNylasThreadId(id) {
  const s = String(id || '');
  return s.startsWith('nylast:') ? s.slice(7) : s;
}

function formatParticipants(list = []) {
  if (!Array.isArray(list)) return '';
  return list
    .map((p) => {
      if (!p) return '';
      const name = String(p.name || '').trim();
      const email = String(p.email || '').trim();
      if (name && email) return `${name} <${email}>`;
      return email || name;
    })
    .filter(Boolean)
    .join(', ');
}

function stripHtml(html = '') {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapNylasMessageToSummary(msg) {
  const folders = Array.isArray(msg.folders) ? msg.folders : [];
  const labelIds = [];
  if (folders.some((f) => String(f).toUpperCase() === 'INBOX')) labelIds.push('INBOX');
  if (folders.some((f) => String(f).toUpperCase() === 'SENT')) labelIds.push('SENT');
  if (msg.unread) labelIds.push('UNREAD');

  const internalDate = msg.date ? Number(msg.date) * 1000 : null;
  return {
    id: encodeNylasMessageId(msg.id),
    threadId: encodeNylasThreadId(msg.thread_id || msg.id),
    from: formatParticipants(msg.from),
    to: formatParticipants(msg.to),
    subject: msg.subject || '(No Subject)',
    date: internalDate ? new Date(internalDate).toUTCString() : '',
    internalDate,
    snippet: msg.snippet || stripHtml(msg.body || '').slice(0, 220),
    unread: Boolean(msg.unread),
    labelIds,
  };
}

function mapNylasMessageToDetail(msg) {
  const summary = mapNylasMessageToSummary(msg);
  const bodyRaw = typeof msg.body === 'string' ? msg.body : '';
  const isHtml = /<[a-z][\s\S]*>/i.test(bodyRaw);
  const attachments = (Array.isArray(msg.attachments) ? msg.attachments : []).map((att) => ({
    attachmentId: att.id,
    filename: att.filename || 'attachment',
    mimeType: att.content_type || 'application/octet-stream',
    size: Number(att.size || 0),
    isInline: Boolean(att.is_inline),
  }));

  return {
    ...summary,
    cc: formatParticipants(msg.cc),
    replyTo: formatParticipants(msg.reply_to),
    messageIdHeader: msg.id,
    referencesHeader: '',
    bodyHtml: isHtml ? bodyRaw : '',
    bodyText: isHtml ? stripHtml(bodyRaw) : bodyRaw,
    attachments,
  };
}

async function nylasFetch(path, options = {}) {
  const cfg = getNylasConfig();
  if (!cfg.apiKey) {
    throw new Error('NYLAS_API_KEY is not configured.');
  }

  const res = await fetch(`${cfg.apiUri}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      ...(options.body && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const msg = errJson.error?.message || errJson.message || `Nylas API error (${res.status})`;
    throw new Error(msg);
  }
  return res;
}

export function buildNylasAuthUrl({ clientId, redirectUri, apiUri = DEFAULT_NYLAS_API_URI, state, loginHint = '' }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    provider: 'google',
    access_type: 'offline',
    state,
  });
  if (loginHint) {
    params.set('login_hint', loginHint);
  }
  return `${apiUri.replace(/\/+$/, '')}/v3/connect/auth?${params.toString()}`;
}

export async function exchangeNylasCode({ code, clientId, apiKey, redirectUri, apiUri = DEFAULT_NYLAS_API_URI }) {
  const res = await fetch(`${apiUri.replace(/\/+$/, '')}/v3/connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: apiKey,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.grant_id) {
    throw new Error(data.error_description || data.error?.message || data.error || 'Nylas token exchange failed.');
  }
  return {
    grantId: data.grant_id,
    email: String(data.email || '').trim().toLowerCase(),
    provider: data.provider || 'google',
  };
}

export async function listNylasMessages({
  grantId,
  folder = 'inbox',
  q = '',
  maxResults = 25,
  pageToken = '',
}) {
  const params = new URLSearchParams();
  params.set('limit', String(Math.min(Math.max(Number(maxResults) || 25, 1), 100)));
  if (pageToken) params.set('page_token', pageToken);

  if (folder === 'inbox') {
    params.set('in', 'INBOX');
  } else if (folder === 'sent') {
    params.set('in', 'SENT');
  } else if (folder === 'unread') {
    params.set('in', 'INBOX');
    params.set('unread', 'true');
  } else if (folder === 'seen') {
    params.set('in', 'INBOX');
    params.set('unread', 'false');
  }

  if (q && q.trim()) {
    params.set('search_query_native', q.trim());
  }

  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages?${params.toString()}`);
  const json = await res.json();
  const data = Array.isArray(json.data) ? json.data : [];

  return {
    messages: data.map(mapNylasMessageToSummary),
    nextPageToken: json.next_cursor || null,
    resultSizeEstimate: data.length + (json.next_cursor ? 25 : 0),
  };
}

export async function getNylasMessageDetail({ grantId, messageId }) {
  const rawId = decodeNylasMessageId(messageId);
  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(rawId)}`);
  const json = await res.json();
  return mapNylasMessageToDetail(json.data || json);
}

export async function downloadNylasAttachment({ grantId, messageId, attachmentId }) {
  const rawId = decodeNylasMessageId(messageId);
  const res = await nylasFetch(
    `/v3/grants/${encodeURIComponent(grantId)}/attachments/${encodeURIComponent(attachmentId)}/download?message_id=${encodeURIComponent(rawId)}`
  );
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function getNylasThreadMessages({ grantId, threadId }) {
  const rawThread = decodeNylasThreadId(threadId);
  const params = new URLSearchParams({ thread_id: rawThread, limit: '25' });
  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages?${params.toString()}`);
  const json = await res.json();
  const data = Array.isArray(json.data) ? json.data : [];
  return data.map(mapNylasMessageToDetail).sort((a, b) => (a.internalDate || 0) - (b.internalDate || 0));
}

export async function performNylasAction({ grantId, messageId, action }) {
  const rawId = decodeNylasMessageId(messageId);
  if (action === 'trash') {
    await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(rawId)}`, {
      method: 'PUT',
      body: JSON.stringify({ folders: ['TRASH'] }),
    });
    return { ok: true, action, messageId };
  }

  const unread = action === 'mark_unread';
  await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages/${encodeURIComponent(rawId)}`, {
    method: 'PUT',
    body: JSON.stringify({ unread }),
  });
  return { ok: true, action, messageId };
}

export async function listNylasFolders({ grantId }) {
  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/folders`);
  const json = await res.json();
  const data = Array.isArray(json.data) ? json.data : [];
  return data
    .filter((f) => {
      const nameLower = String(f.name || f.id || '').trim().toLowerCase();
      return nameLower && !SYSTEM_FOLDERS.has(nameLower);
    })
    .map((f) => ({
      id: f.id,
      name: String(f.name || f.id).trim().slice(0, 120),
    }));
}

export async function sendNylasEmail({
  grantId,
  to,
  subject,
  bodyText,
  replyToMessageId = '',
  attachments = [],
}) {
  const payload = {
    subject: subject || '(No Subject)',
    to: [{ email: String(to || '').trim() }],
    body: String(bodyText || '').replace(/\n/g, '<br/>'),
  };

  if (replyToMessageId && isNylasMessageId(replyToMessageId)) {
    payload.reply_to_message_id = decodeNylasMessageId(replyToMessageId);
  }

  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments.map((att) => ({
      filename: String(att.name || 'attachment'),
      content_type: String(att.type || 'application/octet-stream'),
      content: String(att.base64 || ''),
    }));
  }

  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages/send`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  const sent = json.data || json;
  return {
    ok: true,
    id: sent.id ? encodeNylasMessageId(sent.id) : `nylas_${Date.now()}`,
    threadId: sent.thread_id ? encodeNylasThreadId(sent.thread_id) : null,
  };
}

export async function searchNylasSeoReports({ grantId, projectQuery = '' }) {
  const q = projectQuery
    ? `"${projectQuery}" ("Monthly SEO" OR "GMB Report")`
    : '("Monthly SEO" OR "GMB Report")';

  const params = new URLSearchParams({ limit: '15', search_query_native: q });
  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages?${params.toString()}`);
  const json = await res.json();
  const data = Array.isArray(json.data) ? json.data : [];

  return data.slice(0, 12).map((msg) => {
    const detail = mapNylasMessageToDetail(msg);
    return {
      id: detail.id,
      subject: detail.subject,
      from: detail.from,
      date: detail.date,
      bodyHtml: detail.bodyHtml,
      bodyText: detail.bodyText,
      attachments: detail.attachments,
    };
  });
}

export async function findNylasRepliedThreadIds({ grantId, threadIds = [] }) {
  const targets = new Set(threadIds.filter((t) => typeof t === 'string' && isNylasThreadId(t)));
  if (targets.size === 0) return new Set();

  const res = await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}/messages?in=SENT&limit=40`);
  const json = await res.json();
  const data = Array.isArray(json.data) ? json.data : [];
  const replied = new Set();

  for (const m of data) {
    const encodedThread = encodeNylasThreadId(m.thread_id);
    if (encodedThread && targets.has(encodedThread)) {
      replied.add(encodedThread);
    }
  }
  return replied;
}

export async function revokeNylasGrant({ grantId }) {
  try {
    await nylasFetch(`/v3/grants/${encodeURIComponent(grantId)}`, { method: 'DELETE' });
  } catch {
    // Non-fatal cleanup
  }
}
